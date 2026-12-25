import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["ALLOW_PRIVATE_WEBHOOKS"] = "false"
os.environ["SUPER_ADMIN_NAME"] = "Super Admin Teste"
os.environ["SUPER_ADMIN_EMAIL"] = "admin@teste.local"
os.environ["SUPER_ADMIN_PASSWORD"] = "SenhaTeste@123"
os.environ["JWT_SECRET"] = "segredo-de-teste-unitario-roteiroflow-2026"

from app import config  # noqa: E402
from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.services import upload_service  # noqa: E402
from app.services.auth_service import seed_super_admin  # noqa: E402


@pytest.fixture()
def test_env(tmp_path: Path):
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    config.UPLOAD_DIR = upload_dir
    upload_service.UPLOAD_DIR = upload_dir

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    with TestingSession() as seed_db:
        seed_super_admin(seed_db)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"email": "admin@teste.local", "password": "SenhaTeste@123"},
        )
        assert login_res.status_code == 200
        yield client, TestingSession, upload_dir

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
