"""Script rastreável: cria tabela users para autenticação Super Admin."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Tabela users sincronizada com sucesso.")
