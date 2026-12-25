"""Script rastreável: cria tabela password_reset_tokens para links de uso único."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Tabela password_reset_tokens sincronizada com sucesso.")
