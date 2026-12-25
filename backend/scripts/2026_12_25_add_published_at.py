"""Script rastreável: adiciona coluna published_at na tabela scripts."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Coluna published_at sincronizada com sucesso.")
