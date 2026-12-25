from app.models import User


def test_list_create_and_delete_user_with_argon2id(test_env):
    client, SessionLocal, _ = test_env

    # Listagem paginada traz apenas o super admin da fixture
    listing = client.get("/api/users?page=1&limit=5")
    assert listing.status_code == 200
    assert listing.json()["total"] == 1
    assert listing.json()["items"][0]["role"] == "super_admin"

    # Rejeita senha fraca (menor que 12 chars ou sem especial/maiúscula/número)
    weak = client.post(
        "/api/users",
        json={
            "name": "Senha Fraca",
            "email": "fraca@empresa.com",
            "password": "abc",
            "role": "user",
        },
    )
    assert weak.status_code == 422

    # Rejeita cargos não permitidos (expert e super_admin)
    for bad_role in ("expert", "super_admin"):
        bad = client.post(
            "/api/users",
            json={
                "name": "Cargo Invalido",
                "email": f"{bad_role}@empresa.com",
                "password": "SenhaForte@2026",
                "role": bad_role,
            },
        )
        assert bad.status_code == 422

    # Cria novo usuário com cargo 'user' e senha forte
    created = client.post(
        "/api/users",
        json={
            "name": "Usuário Parceiro",
            "email": "parceiro@empresa.com",
            "whatsapp": "(11) 99999-8888",
            "password": "SenhaForte@2026",
            "role": "user",
        },
    )
    assert created.status_code == 201
    user_data = created.json()
    assert user_data["email"] == "parceiro@empresa.com"
    assert user_data["whatsapp"] == "(11) 99999-8888"
    assert user_data["role"] == "user"

    # Verifica que a senha foi salva com Argon2id
    with SessionLocal() as db:
        db_user = db.query(User).filter(User.id == user_data["id"]).first()
        assert db_user is not None
        assert db_user.password_hash.startswith("$argon2id$")

    # Mesmo após criar usuário mais recente, Super Admin continua sempre em 1º
    after_listing = client.get("/api/users?page=1&limit=5").json()
    assert after_listing["total"] == 2
    assert after_listing["items"][0]["role"] == "super_admin"

    # Bloqueia e-mail duplicado
    dup = client.post(
        "/api/users",
        json={
            "name": "Duplicado",
            "email": "parceiro@empresa.com",
            "password": "OutraSenha@2026",
            "role": "admin",
        },
    )
    assert dup.status_code == 409

    # Não permite excluir o próprio super admin logado nem editá-lo ou redefinir senha
    me_id = client.get("/api/auth/me").json()["id"]
    self_del = client.delete(f"/api/users/{me_id}")
    assert self_del.status_code == 400
    assert client.put(
        f"/api/users/{me_id}",
        json={"name": "Outro", "email": "admin@teste.local", "role": "admin", "is_active": True},
    ).status_code == 403
    assert client.post(
        f"/api/users/{me_id}/reset-password",
        json={"password": "NovaSenhaForte@2026"},
    ).status_code == 403

    # Edita informações do usuário comum (nome, whatsapp, cargo)
    upd = client.put(
        f"/api/users/{user_data['id']}",
        json={
            "name": "Parceiro Editado",
            "email": "parceiro@empresa.com",
            "whatsapp": "+351 912345678",
            "role": "admin",
            "is_active": True,
        },
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Parceiro Editado"
    assert upd.json()["whatsapp"] == "+351 912345678"
    assert upd.json()["role"] == "admin"

    # Redefine senha com validação forte + hash Argon2id
    weak_reset = client.post(f"/api/users/{user_data['id']}/reset-password", json={"password": "123"})
    assert weak_reset.status_code == 422

    ok_reset = client.post(
        f"/api/users/{user_data['id']}/reset-password",
        json={"password": "NovaSenhaForte@2027"},
    )
    assert ok_reset.status_code == 200
    with SessionLocal() as db:
        db_user = db.query(User).filter(User.id == user_data["id"]).first()
        assert db_user.password_hash.startswith("$argon2id$")

    # Exclui o usuário criado
    deleted = client.delete(f"/api/users/{user_data['id']}")
    assert deleted.status_code == 200
    assert client.get("/api/users").json()["total"] == 1


def test_reset_password_link_single_use_and_confirm_match(test_env):
    client, SessionLocal, _ = test_env

    user = client.post(
        "/api/users",
        json={
            "name": "Usuário Link",
            "email": "link@empresa.com",
            "password": "SenhaInicial@2026",
            "role": "user",
        },
    ).json()

    # Super Admin não pode gerar link
    me_id = client.get("/api/auth/me").json()["id"]
    assert client.post(f"/api/users/{me_id}/reset-password-link").status_code == 403

    # Gera link único
    link_res = client.post(f"/api/users/{user['id']}/reset-password-link")
    assert link_res.status_code == 200
    reset_path = link_res.json()["reset_path"]
    assert reset_path.startswith("/redefinir-senha?token=")
    token = reset_path.split("token=")[1]

    # Valida token publicamente
    val = client.get(f"/api/auth/reset-password/validate?token={token}")
    assert val.status_code == 200
    assert val.json()["email"] == "link@empresa.com"

    # Rejeita quando senhas não coincidem
    mismatch = client.post(
        "/api/auth/reset-password/confirm",
        json={
            "token": token,
            "password": "NovaSenhaForte@2027",
            "confirm_password": "OutraSenhaForte@2027",
        },
    )
    assert mismatch.status_code == 400
    assert "não coincidem" in mismatch.json()["detail"].lower()

    # Confirma troca com duas senhas iguais
    ok = client.post(
        "/api/auth/reset-password/confirm",
        json={
            "token": token,
            "password": "NovaSenhaForte@2027",
            "confirm_password": "NovaSenhaForte@2027",
        },
    )
    assert ok.status_code == 200

    # Hash salvo com Argon2id
    with SessionLocal() as db:
        db_user = db.query(User).filter(User.id == user["id"]).first()
        assert db_user.password_hash.startswith("$argon2id$")

    # Reutilizar o mesmo token deve falhar (uso único)
    reused = client.get(f"/api/auth/reset-password/validate?token={token}")
    assert reused.status_code == 400

    # Login funciona com a nova senha
    login_new = client.post(
        "/api/auth/login",
        json={"email": "link@empresa.com", "password": "NovaSenhaForte@2027"},
    )
    assert login_new.status_code == 200
