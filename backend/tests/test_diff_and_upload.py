from app.services.diff_service import compute_word_diff


def _valid_png_bytes() -> bytes:
    # Assinatura válida PNG mínima (1x1 pixel)
    return (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
        b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
        b"\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_word_diff_no_change_and_with_change():
    segs, summary = compute_word_diff("Olá mundo", "Olá mundo")
    assert summary["has_changes"] is False
    assert segs == [{"kind": "equal", "text": "Olá mundo"}]

    segs2, summary2 = compute_word_diff("Vender em dias", "Vender em horas")
    assert summary2["has_changes"] is True
    assert summary2["removed_words"] == 1
    assert summary2["added_words"] == 1
    assert any(s["kind"] == "removed" and "dias" in s["text"] for s in segs2)
    assert any(s["kind"] == "added" and "horas" in s["text"] for s in segs2)


def test_upload_valid_png_and_block_svg_and_fake_magic(test_env):
    client, _, _ = test_env
    script = client.post("/api/scripts", json={"title": "Com Imagem", "body": "Texto"}).json()
    sid = script["id"]

    # Bloqueia SVG
    bad_svg = client.post(
        f"/api/scripts/{sid}/images",
        files=[("files", ("evil.svg", b"<svg></svg>", "image/svg+xml"))],
    )
    assert bad_svg.status_code == 400

    # Bloqueia PNG falso (magic bytes inválidos)
    fake_png = client.post(
        f"/api/scripts/{sid}/images",
        files=[("files", ("fake.png", b"not-a-real-png", "image/png"))],
    )
    assert fake_png.status_code == 400

    # Aceita PNG válido e serve o arquivo
    ok = client.post(
        f"/api/scripts/{sid}/images",
        files=[("files", ("ref.png", _valid_png_bytes(), "image/png"))],
    )
    assert ok.status_code == 201
    img = ok.json()[0]
    served = client.get(img["url"])
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/png"

    # Remove imagem
    rm = client.delete(f"/api/scripts/{sid}/images/{img['id']}")
    assert rm.status_code == 200
    assert client.get(img["url"]).status_code == 404


def test_webhook_blocks_private_url_by_default(test_env):
    client, _, _ = test_env
    res = client.put(
        "/api/settings/webhook",
        json={
            "name": "OpenBot",
            "webhook_url": "http://127.0.0.1:9000/hook",
            "is_enabled": True,
        },
    )
    assert res.status_code == 400
    assert "bloqueadas" in res.json()["detail"].lower()


def test_webhook_secret_is_masked(test_env):
    client, _, _ = test_env
    with __import__("unittest.mock").mock.patch(
        "app.services.webhook_service.socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
    ):
        save = client.put(
            "/api/settings/webhook",
            json={
                "name": "OpenBot",
                "webhook_url": "https://example.com/hook",
                "secret_token": "tok_super_secret_9876",
                "is_enabled": True,
            },
        )
    assert save.status_code == 200
    body = save.json()
    assert body["has_secret"] is True
    assert body["secret_preview"] == "****9876"
    assert "tok_super_secret_9876" not in str(body)


def test_webhook_respects_enabled_events(test_env):
    client, _, _ = test_env
    from unittest.mock import MagicMock, patch

    mock_resp = MagicMock(status_code=200, text='{"ok": true}')
    mock_client_instance = MagicMock()
    mock_client_instance.post.return_value = mock_resp
    mock_client_instance.__enter__.return_value = mock_client_instance
    mock_client_instance.__exit__.return_value = False

    with patch(
        "app.services.webhook_service.socket.getaddrinfo",
        return_value=[(2, 1, 6, "", ("93.184.216.34", 443))],
    ), patch("app.services.webhook_service.httpx.Client", return_value=mock_client_instance):
        # Ativa apenas script.created
        save = client.put(
            "/api/settings/webhook",
            json={
                "name": "OpenBot",
                "webhook_url": "https://example.com/hook",
                "is_enabled": True,
                "enabled_events": ["script.created"],
            },
        )
        assert save.status_code == 200
        assert save.json()["enabled_events"] == ["script.created"]

        # Criar roteiro deve disparar script.created
        created = client.post("/api/scripts", json={"title": "Evento Criado", "body": "Corpo"})
        assert created.status_code == 201
        assert mock_client_instance.post.call_count == 1

        # Reprovar (desativado) NÃO deve disparar
        sid = created.json()["id"]
        rej = client.post(f"/api/scripts/{sid}/reject", json={"feedback_note": "Sem disparo"})
        assert rej.status_code == 200
        assert mock_client_instance.post.call_count == 1

        # Histórico paginado deve conter 1 item
        logs = client.get("/api/settings/webhook/logs?page=1&limit=20").json()
        assert logs["total"] == 1
        assert logs["items"][0]["event_type"] == "script.created"
