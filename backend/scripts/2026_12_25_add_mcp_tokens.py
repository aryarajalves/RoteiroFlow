"""Script rastreável: cria tabela mcp_tokens para integração MCP Streamable HTTP."""

from app.database import run_auto_migrations


if __name__ == "__main__":
    run_auto_migrations()
    print("Tabela mcp_tokens sincronizada com sucesso.")
