import base64
import json


def _valid_png_b64() -> str:
    raw = (
        b"\x89PNG\r\n\x1a\n"
        b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
        b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
        b"\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    return base64.b64encode(raw).decode("ascii")


def test_mcp_requires_token_and_enforces_scopes(test_env):
    client, _, _ = test_env

    # Sem token -> 401
    anon = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert anon.status_code == 401

    # Cria token apenas com leitura
    tok_res = client.post(
        "/api/mcp/tokens",
        json={"name": "Bot Leitura", "scopes": ["scripts:read"]},
    )
    assert tok_res.status_code == 201
    read_token = tok_res.json()["token"]
    assert read_token.startswith("rf_")
    headers = {"Authorization": f"Bearer {read_token}"}

    # initialize funciona
    init = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
    assert init.status_code == 200
    assert init.json()["result"]["protocolVersion"] == "2024-11-05"

    # tools/list expõe apenas ferramentas de scripts:read
    listed = client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    tool_names = [t["name"] for t in listed.json()["result"]["tools"]]
    assert "listar_roteiros" in tool_names
    assert "resumo_fila" in tool_names
    assert "criar_roteiro" not in tool_names
    assert "excluir_roteiro" not in tool_names

    # Tentar criar roteiro sem escopo scripts:write -> erro -32003
    denied = client.post(
        "/mcp",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "criar_roteiro", "arguments": {"title": "X", "body": "Y"}},
        },
    )
    assert denied.json()["error"]["code"] == -32003


def test_mcp_full_script_automation_flow(test_env):
    client, _, _ = test_env

    # Cria token com todos os escopos permitidos (sem delete)
    tok_res = client.post(
        "/api/mcp/tokens",
        json={
            "name": "Robocode Full",
            "scopes": ["scripts:read", "scripts:write", "scripts:status"],
            "expires_in_days": 30,
        },
    )
    assert tok_res.status_code == 201
    tok_id = tok_res.json()["id"]
    raw_token = tok_res.json()["token"]
    headers = {"Authorization": f"Bearer {raw_token}"}

    # 1. Criar roteiro via MCP
    create = client.post(
        "/mcp",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "criar_roteiro",
                "arguments": {
                    "title": "Roteiro Automático MCP",
                    "body": "Gancho inicial criado pelo Robocode.",
                    "is_urgent": True,
                    "publish_date": "2026-12-28",
                },
            },
        },
    )
    created_data = json.loads(create.json()["result"]["content"][0]["text"])
    assert created_data["title"] == "Roteiro Automático MCP"
    assert created_data["is_urgent"] is True
    sid = created_data["id"]

    # 2. Anexar imagem via base64
    attach = client.post(
        "/mcp",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "anexar_imagem_roteiro",
                "arguments": {
                    "script_id": sid,
                    "filename": "capa.png",
                    "content_type": "image/png",
                    "image_base64": _valid_png_b64(),
                },
            },
        },
    )
    assert attach.json()["result"]["isError"] is False

    # 3. Alterar status via MCP
    st = client.post(
        "/mcp",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "alterar_status_roteiro",
                "arguments": {"script_id": sid, "status": "approved"},
            },
        },
    )
    st_data = json.loads(st.json()["result"]["content"][0]["text"])
    assert st_data["status"] == "approved"

    # 4. Resumo fila
    summary = client.post(
        "/mcp",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "resumo_fila", "arguments": {}},
        },
    )
    sum_data = json.loads(summary.json()["result"]["content"][0]["text"])
    assert sum_data["approved"] == 1
    assert sum_data["urgent"] == 1

    # 5. Confirmar que excluir_roteiro não está mais disponível no MCP
    deleted = client.post(
        "/mcp",
        headers=headers,
        json={
            "jsonrpc": "2.0",
            "id": 5,
            "method": "tools/call",
            "params": {"name": "excluir_roteiro", "arguments": {"script_id": sid}},
        },
    )
    assert deleted.json()["error"]["code"] == -32601

    # 6. Revogar token e garantir 401
    assert client.delete(f"/api/mcp/tokens/{tok_id}").status_code == 200
    assert client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 6, "method": "ping"}).status_code == 401
