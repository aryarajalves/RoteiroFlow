import os
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

load_dotenv()

APP_NAME = "RoteiroFlow API"
APP_VERSION = "1.0.0"

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./roteiroflow.db",
)

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "./uploads")).resolve()
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_IMAGE_SIZE_MB = int(os.getenv("MAX_IMAGE_SIZE_MB", "5"))
MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024
MAX_IMAGES_PER_SCRIPT = 6

OPENBOT_WEBHOOK_URL = os.getenv("OPENBOT_WEBHOOK_URL", "").strip()
OPENBOT_WEBHOOK_SECRET = os.getenv("OPENBOT_WEBHOOK_SECRET", "").strip()
ALLOW_PRIVATE_WEBHOOKS = os.getenv("ALLOW_PRIVATE_WEBHOOKS", "false").lower() == "true"

# Domínio público unificado (aceita "roteiroflow.seudominio.com" ou "https://roteiroflow.seudominio.com")
APP_DOMAIN = os.getenv("APP_DOMAIN", "").strip().rstrip("/")
_NORMALIZED_APP_URL = (
    APP_DOMAIN
    if APP_DOMAIN.startswith(("http://", "https://"))
    else (f"https://{APP_DOMAIN}" if APP_DOMAIN else "")
)

# URL pública completa (usa PUBLIC_APP_URL se informada; caso contrário deriva de APP_DOMAIN)
PUBLIC_APP_URL = os.getenv("PUBLIC_APP_URL", "").strip().rstrip("/") or _NORMALIZED_APP_URL

_DEFAULT_CORS = _NORMALIZED_APP_URL or "http://localhost:5173,http://localhost:3000,http://localhost:8080,http://127.0.0.1:8080"
_RAW_CORS = os.getenv("CORS_ORIGINS", "").strip() or _DEFAULT_CORS
CORS_ORIGINS = [origin.strip() for origin in _RAW_CORS.split(",") if origin.strip()]

SEED_DEMO_DATA = os.getenv("SEED_DEMO_DATA", "true").lower() == "true"

APP_TIMEZONE_NAME = os.getenv("APP_TIMEZONE", "America/Sao_Paulo")
APP_TIMEZONE = ZoneInfo(APP_TIMEZONE_NAME)

# Autenticação do primeiro usuário (Super Admin)
SUPER_ADMIN_NAME = os.getenv("SUPER_ADMIN_NAME", "Super Admin").strip() or "Super Admin"
SUPER_ADMIN_EMAIL = os.getenv("SUPER_ADMIN_EMAIL", "").strip().lower()
SUPER_ADMIN_PASSWORD = os.getenv("SUPER_ADMIN_PASSWORD", "")
JWT_SECRET = os.getenv("JWT_SECRET", "roteiroflow_fallback_dev_secret_change_me")
SESSION_EXPIRE_HOURS = int(os.getenv("SESSION_EXPIRE_HOURS", "24"))
SESSION_COOKIE_NAME = "rf_session"
