"""Script rastreável: adiciona coluna enabled_events em webhook_settings."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Coluna enabled_events sincronizada com sucesso.")
