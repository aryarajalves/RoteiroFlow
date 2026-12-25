from unittest.mock import MagicMock, patch

from app.models import WebhookLog


def test_health_check(test_env):
    client, _, _ = test_env
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_create_list_ordering_and_pagination(test_env):
    client, _, _ = test_env

    # Cria normal primeiro, depois urgente com data mais próxima
    r1 = client.post(
        "/api/scripts",
        json={
            "title": "Roteiro Normal",
            "body": "Texto normal de teste.",
            "is_urgent": False,
            "publish_date": "2026-12-30",
        },
    )
    assert r1.status_code == 201
    assert r1.json()["status"] == "pending_approval"

    r2 = client.post(
        "/api/scripts",
        json={
            "title": "Roteiro Urgente",
            "body": "Texto urgente prioritário.",
            "is_urgent": True,
            "publish_date": "2026-12-27",
        },
    )
    assert r2.status_code == 201

    listing = client.get("/api/scripts?page=1&limit=10")
    assert listing.status_code == 200
    data = listing.json()
    assert data["total"] == 2
    assert data["items"][0]["title"] == "Roteiro Urgente"
    assert data["items"][1]["title"] == "Roteiro Normal"

    # Filtro apenas urgentes
    urgent_res = client.get("/api/scripts?urgent_only=true")
    assert urgent_res.status_code == 200
    assert urgent_res.json()["total"] == 1
    assert urgent_res.json()["items"][0]["is_urgent"] is True


def test_expert_edit_returns_to_creator_with_diff_then_creator_approves(test_env):
    client, SessionLocal, _ = test_env

    created = client.post(
        "/api/scripts",
        json={
            "title": "Anúncio Principal",
            "body": "Você gasta dias criando roteiros ruins.",
            "is_urgent": True,
            "publish_date": "2026-12-28",
        },
    ).json()
    script_id = created["id"]

    # Expert configura webhook (mockado)
    client.put(
        "/api/settings/webhook",
        json={
            "name": "OpenBot",
            "webhook_url": "https://example.com/webhook/openbot",
            "secret_token": "segredo-super-forte-1234",
            "is_enabled": True,
        },
    )

    # Expert edita -> NÃO deve aprovar nem disparar webhook ainda
    with patch("app.services.webhook_service.httpx.Client") as mock_http:
        edit_res = client.post(
            f"/api/scripts/{script_id}/expert-edit",
            json={
                "body": "Você gasta horas criando roteiros que convertem.",
                "feedback_note": "Ajustei o prazo e o final.",
            },
        )
        assert edit_res.status_code == 200
        edited = edit_res.json()
        assert edited["status"] == "expert_edited"
        assert edited["has_edits"] is True
        assert edited["diff_summary"]["has_changes"] is True
        assert any(seg["kind"] == "removed" for seg in edited["diff_segments"])
        assert any(seg["kind"] == "added" for seg in edited["diff_segments"])
        assert len(edited["versions"]) == 2
        mock_http.assert_not_called()

    # Criador aprova a edição -> agora dispara webhook OpenBot
    mock_resp = MagicMock(status_code=200, text='{"ok": true}')
    mock_client_instance = MagicMock()
    mock_client_instance.post.return_value = mock_resp
    mock_client_instance.__enter__.return_value = mock_client_instance
    mock_client_instance.__exit__.return_value = False

    with patch("app.services.webhook_service.httpx.Client", return_value=mock_client_instance):
        with patch("app.services.webhook_service.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
            approve_res = client.post(f"/api/scripts/{script_id}/approve?approved_by=creator")
            assert approve_res.status_code == 200
            approved = approve_res.json()
            assert approved["status"] == "approved"
            assert approved["approved_at"] is not None
            mock_client_instance.post.assert_called_once()

    with SessionLocal() as db:
        logs = db.query(WebhookLog).filter(WebhookLog.script_id == script_id).all()
        assert len(logs) == 1
        assert logs[0].success is True
        assert logs[0].response_status == 200


def test_request_changes_reject_and_bulk_delete(test_env):
    client, _, _ = test_env

    s1 = client.post("/api/scripts", json={"title": "S1", "body": "Texto 1"}).json()
    s2 = client.post("/api/scripts", json={"title": "S2", "body": "Texto 2"}).json()

    rc = client.post(f"/api/scripts/{s1['id']}/request-changes", json={"feedback_note": "Melhorar gancho"})
    assert rc.status_code == 200
    assert rc.json()["status"] == "changes_requested"
    assert rc.json()["feedback_note"] == "Melhorar gancho"

    rj = client.post(f"/api/scripts/{s2['id']}/reject", json={"feedback_note": "Fora do tema"})
    assert rj.status_code == 200
    assert rj.json()["status"] == "rejected"

    bulk = client.post("/api/scripts/bulk-delete", json={"ids": [s1["id"], s2["id"]]})
    assert bulk.status_code == 200
    assert bulk.json()["deleted_count"] == 2
    assert client.get("/api/scripts").json()["total"] == 0


def test_publish_requires_approved_and_blocks_duplicate(test_env):
    client, _, _ = test_env
    script = client.post("/api/scripts", json={"title": "Para Publicar", "body": "Corpo do roteiro"}).json()
    sid = script["id"]

    # Não pode publicar antes de aprovar
    early = client.post(f"/api/scripts/{sid}/publish")
    assert early.status_code == 400
    assert "aprovados" in early.json()["detail"].lower()

    # Aprova e depois publica
    assert client.post(f"/api/scripts/{sid}/approve?approved_by=expert").status_code == 200
    pub = client.post(f"/api/scripts/{sid}/publish")
    assert pub.status_code == 200
    assert pub.json()["status"] == "published"
    assert pub.json()["published_at"] is not None

    # Bloqueia publicação duplicada
    dup = client.post(f"/api/scripts/{sid}/publish")
    assert dup.status_code == 400
    assert "já está marcado como publicado" in dup.json()["detail"].lower()


def test_change_status_forward_and_backward(test_env):
    client, _, _ = test_env
    script = client.post("/api/scripts", json={"title": "Fluxo Livre", "body": "Texto"}).json()
    sid = script["id"]

    # Avança direto para aprovado
    app_res = client.post(f"/api/scripts/{sid}/status", json={"status": "approved"})
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "approved"
    assert app_res.json()["approved_at"] is not None

    # Retrocede para aguardando aprovação (limpa approved_at/published_at)
    back_res = client.post(f"/api/scripts/{sid}/status", json={"status": "pending_approval"})
    assert back_res.status_code == 200
    assert back_res.json()["status"] == "pending_approval"
    assert back_res.json()["approved_at"] is None
    assert back_res.json()["published_at"] is None

    # Bloqueia alterar para o mesmo status
    same_res = client.post(f"/api/scripts/{sid}/status", json={"status": "pending_approval"})
    assert same_res.status_code == 400
