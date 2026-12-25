import logging
from datetime import datetime

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import APP_TIMEZONE, DATABASE_URL

logger = logging.getLogger("roteiroflow.database")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def now_local() -> datetime:
    """Retorna data/hora atual no fuso do negócio (America/Sao_Paulo)."""
    return datetime.now(APP_TIMEZONE).replace(tzinfo=None)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _column_exists_sqlite(conn, table_name: str, column_name: str) -> bool:
    rows = conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
    return any(row[1] == column_name for row in rows)


def run_auto_migrations() -> None:
    """Cria tabelas/índices e garante colunas novas de forma idempotente."""
    # Import local evitado no topo usando registro feito em main.py
    Base.metadata.create_all(bind=engine)
    dialect = engine.dialect.name
    inspector = inspect(engine)

    with engine.begin() as conn:
        if dialect == "postgresql":
            ddl_statements = [
                "CREATE INDEX IF NOT EXISTS ix_scripts_status ON scripts (status);",
                "CREATE INDEX IF NOT EXISTS ix_scripts_is_urgent ON scripts (is_urgent);",
                "CREATE INDEX IF NOT EXISTS ix_scripts_publish_date ON scripts (publish_date);",
                "CREATE INDEX IF NOT EXISTS ix_scripts_created_at ON scripts (created_at);",
                "CREATE INDEX IF NOT EXISTS ix_script_images_script_id ON script_images (script_id);",
                "CREATE INDEX IF NOT EXISTS ix_script_versions_script_id ON script_versions (script_id);",
                "CREATE INDEX IF NOT EXISTS ix_webhook_logs_script_id ON webhook_logs (script_id);",
                "CREATE INDEX IF NOT EXISTS ix_webhook_logs_created_at ON webhook_logs (created_at);",
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);",
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_password_reset_tokens_token_hash ON password_reset_tokens (token_hash);",
                "CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_user_id ON password_reset_tokens (user_id);",
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_mcp_tokens_token_hash ON mcp_tokens (token_hash);",
                "CREATE INDEX IF NOT EXISTS ix_mcp_tokens_created_at ON mcp_tokens (created_at);",
                "ALTER TABLE scripts ADD COLUMN IF NOT EXISTS feedback_note TEXT;",
                "ALTER TABLE scripts ADD COLUMN IF NOT EXISTS last_edited_by VARCHAR(30) DEFAULT 'creator';",
                "ALTER TABLE scripts ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP;",
                "ALTER TABLE scripts ADD COLUMN IF NOT EXISTS published_at TIMESTAMP;",
                "ALTER TABLE webhook_settings ADD COLUMN IF NOT EXISTS enabled_events TEXT DEFAULT '[\"script.approved\", \"script.published\"]';",
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp VARCHAR(30);",
            ]
            for stmt in ddl_statements:
                conn.execute(text(stmt))
        elif dialect == "sqlite":
            if "scripts" in inspector.get_table_names():
                for col_name, col_def in [
                    ("feedback_note", "TEXT"),
                    ("last_edited_by", "VARCHAR(30) DEFAULT 'creator'"),
                    ("approved_at", "DATETIME"),
                    ("published_at", "DATETIME"),
                ]:
                    if not _column_exists_sqlite(conn, "scripts", col_name):
                        conn.execute(text(f"ALTER TABLE scripts ADD COLUMN {col_name} {col_def}"))
            if "webhook_settings" in inspector.get_table_names():
                if not _column_exists_sqlite(conn, "webhook_settings", "enabled_events"):
                    conn.execute(
                        text(
                            "ALTER TABLE webhook_settings ADD COLUMN enabled_events TEXT "
                            "DEFAULT '[\"script.approved\", \"script.published\"]'"
                        )
                    )
            if "users" in inspector.get_table_names():
                if not _column_exists_sqlite(conn, "users", "whatsapp"):
                    conn.execute(text("ALTER TABLE users ADD COLUMN whatsapp VARCHAR(30)"))

    logger.info("Auto-migração do banco concluída (dialect=%s).", dialect)
