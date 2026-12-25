from fastapi.testclient import TestClient

from app.main import app
from app.models import User
from app.services.auth_service import hash_password, needs_rehash, verify_password


def test_password_hash_uses_argon2id():
    hashed = hash_password("MinhaSenhaForte@2026")
    assert hashed.startswith("$argon2id$")
    assert verify_password("MinhaSenhaForte@2026", hashed) is True
    assert verify_password("Errada", hashed) is False
    assert needs_rehash(hashed) is False


def test_super_admin_hash_stored_as_argon2id(test_env):
    _, SessionLocal, _ = test_env
    with SessionLocal() as db:
        admin = db.query(User).filter(User.email == "admin@teste.local").first()
        assert admin is not None
        assert admin.password_hash.startswith("$argon2id$")


def test_scripts_requires_authentication(test_env):
    _, _, _ = test_env
    # Cliente sem cookie/token deve receber 401
    with TestClient(app) as anon:
        res = anon.get("/api/scripts")
        assert res.status_code == 401
        assert "autenticação" in res.json()["detail"].lower()


def test_login_invalid_and_valid_and_logout(test_env):
    client, _, _ = test_env
    # Logout da sessão pré-logada da fixture
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    # Senha errada
    bad = client.post(
        "/api/auth/login",
        json={"email": "admin@teste.local", "password": "errada"},
    )
    assert bad.status_code == 401

    # Login válido do Super Admin vindo do .env
    ok = client.post(
        "/api/auth/login",
        json={"email": "admin@teste.local", "password": "SenhaTeste@123"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["user"]["email"] == "admin@teste.local"
    assert body["user"]["role"] == "super_admin"
    assert body["access_token"]

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "admin@teste.local"


def test_session_expire_zero_creates_non_expiring_token(test_env):
    from unittest.mock import patch

    from app.models import User
    from app.services.auth_service import create_access_token, decode_access_token

    _, SessionLocal, _ = test_env
    with SessionLocal() as db:
        admin = db.query(User).filter(User.email == "admin@teste.local").first()
        with patch("app.services.auth_service.SESSION_EXPIRE_HOURS", 0):
            token = create_access_token(admin)
            decoded = decode_access_token(token)
            assert decoded is not None
            assert "exp" not in decoded
            assert decoded["email"] == "admin@teste.local"
