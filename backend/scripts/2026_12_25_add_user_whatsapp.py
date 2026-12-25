"""Script rastreável: adiciona coluna whatsapp na tabela users."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Coluna whatsapp sincronizada na tabela users com sucesso.")
