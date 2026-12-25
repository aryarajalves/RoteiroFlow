# RoteiroFlow

Plataforma interna para revisão e aprovação rápida de roteiros com destaque de urgência, comparação visual de alterações (diff), anexos de imagem, gestão de usuários com **Argon2id**, webhooks configuráveis para **OpenBot** e servidor **MCP Streamable HTTP** com tokens por escopo.

## Stack
- **Backend:** Python 3.12 + FastAPI + SQLAlchemy + Argon2id
- **Frontend:** React 18 + Vite + Nginx
- **Banco de dados:** PostgreSQL 16
- **Containers:** Docker Compose (`docker/docker-compose-local.yml`)

## Estrutura do projeto
- `backend/` — API Python (FastAPI), `.env`, `.env.example`, scripts de migração e testes (`pytest`).
- `frontend/` — Interface React (Vite) e testes (`vitest`).
- `docker/` — `docker-compose-local.yml`, `docker-compose-producao.yml`, `Dockerfile.backend`, `Dockerfile.frontend`, `Dockerfile.producao`, `nginx.conf`, `nginx.producao.conf` e `start-producao.sh`.
- `Arquivos/` — Documentação técnica (`DATABASE_SCHEMA_LOG.md`).

## Como rodar no localhost

1. Configure `backend/.env` a partir de `backend/.env.example` (defina `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` e `JWT_SECRET`).
2. Suba a stack:

```bash
docker compose -f docker/docker-compose-local.yml up --build -d
```

- **Frontend:** http://localhost:8080
- **API / Swagger:** http://localhost:8000/docs
- **Endpoint MCP (Streamable HTTP):** http://localhost:8000/mcp (ou http://localhost:8080/mcp)
- **Health check:** http://localhost:8000/api/health
- **PostgreSQL local:** `localhost:5440` (`roteiroflow` / `roteiroflow_local`)

## Funcionalidades
- **Login & Autenticação:** tela de login com arte 3D, Super Admin criado automaticamente via `backend/.env`, hash **Argon2id** e sessão protegida por cookie HttpOnly + Bearer token.
- **Roteiros:** criação com texto livre, data prevista, destaque de urgência, upload seguro de imagens (até 6 por roteiro, máx. 5 MB), histórico de versões, diff visual antes/depois e alteração de status (avançar/retroceder) sempre com pop-up de confirmação.
- **Gestão de Usuários:** listagem paginada (Super Admin sempre em 1º e protegido contra edição/exclusão), criação manual (`Usuário` ou `Admin`) com senha forte (≥ 12 chars, maiúscula, minúscula, número e especial), edição com seletor de DDI pesquisável e link único de redefinição de senha (`/redefinir-senha?token=...`).
- **Configuração & OpenBot:** 3 abas persistentes — **Configuração** (seleção dos eventos de webhook), **Histórico de disparos** (paginado) e **MCP & Tokens** (8 ferramentas com escopos `scripts:read`, `scripts:write` e `scripts:status`, sem exclusão via MCP).

## Testes automatizados

Backend:
```bash
docker exec roteiroflow-backend pytest
```

Frontend:
```bash
cd frontend
npm test
```
