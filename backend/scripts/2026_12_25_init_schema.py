"""Script rastreável de inicialização do schema do RoteiroFlow."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Schema do RoteiroFlow sincronizado com sucesso.")
