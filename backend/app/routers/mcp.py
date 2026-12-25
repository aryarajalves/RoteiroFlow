import hashlib
import json
import logging
import math
import secrets
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.config import APP_NAME, APP_VERSION, PUBLIC_APP_URL
from app.database import get_db, now_local
from app.models import McpToken, User
from app.services.auth_service import get_current_user
from app.services.mcp_tools import (
    MCP_SCOPES,
    MCP_TOOL_DEFINITIONS,
    VALID_MCP_SCOPES,
    execute_mcp_tool,
)

logger = logging.getLogger("roteiroflow.mcp")

router = APIRouter(tags=["MCP & Tokens"])


def _require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role not in {"super_admin", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Apenas administradores podem gerenciar tokens MCP.",
        )
    return current_user


def _parse_scopes(raw: str) -> List[str]:
    try:
        parsed = json.loads(raw or "[]")
        if isinstance(parsed, list):
            return [s for s in parsed if s in VALID_MCP_SCOPES]
    except Exception:
        pass
    return []


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _authenticate_mcp_token(request: Request, db: Session) -> McpToken:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token MCP ausente. Use o cabeçalho Authorization: Bearer rf_...",
        )
    raw_token = auth_header[7:].strip()
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token MCP inválido.",
        )
    token_hash = _hash_token(raw_token)
    record = (
        db.query(McpToken)
        .filter(McpToken.token_hash == token_hash, McpToken.is_active.is_(True))
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token MCP inválido ou revogado.",
        )
    if record.expires_at and record.expires_at < now_local():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token MCP expirado.",
        )
    record.last_used_at = now_local()
    db.commit()
    return record


class McpTokenCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    scopes: List[str] = Field(..., min_length=1)
    expires_in_days: Optional[int] = Field(None, ge=1, le=3650)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Informe um nome para o token.")
        return cleaned

    @field_validator("scopes")
    @classmethod
    def validate_scopes(cls, value: List[str]) -> List[str]:
        cleaned = list(dict.fromkeys([s for s in value if s in VALID_MCP_SCOPES]))
        if not cleaned:
            raise ValueError("Selecione pelo menos um escopo válido.")
        return cleaned


class McpTokenItem(BaseModel):
    id: int
    name: str
    token_prefix: str
    scopes: List[str]
    expires_at: Optional[datetime]
    last_used_at: Optional[datetime]
    is_active: bool
    created_at: datetime


class McpTokenCreateResponse(McpTokenItem):
    token: str


class PaginatedMcpTokensResponse(BaseModel):
    items: List[McpTokenItem]
    total: int
    page: int
    limit: int
    total_pages: int


@router.get("/api/mcp/info")
def get_mcp_info(request: Request, _admin: User = Depends(_require_admin)):
    base_url = PUBLIC_APP_URL or f"{request.url.scheme}://{request.url.netloc}"
    return {
        "mcp_url": f"{base_url.rstrip('/')}/mcp",
        "transport": "Streamable HTTP",
        "public_app_url_configured": bool(PUBLIC_APP_URL),
        "available_scopes": MCP_SCOPES,
        "tools_count": len(MCP_TOOL_DEFINITIONS),
    }


@router.get("/api/mcp/tokens", response_model=PaginatedMcpTokensResponse)
def list_mcp_tokens(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    _admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(McpToken)
    total = query.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    rows = (
        query.order_by(desc(McpToken.created_at), desc(McpToken.id))
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    items = [
        McpTokenItem(
            id=r.id,
            name=r.name,
            token_prefix=r.token_prefix,
            scopes=_parse_scopes(r.scopes),
            expires_at=r.expires_at,
            last_used_at=r.last_used_at,
            is_active=r.is_active,
            created_at=r.created_at,
        )
        for r in rows
    ]
    return PaginatedMcpTokensResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.post("/api/mcp/tokens", response_model=McpTokenCreateResponse, status_code=status.HTTP_201_CREATED)
def create_mcp_token(
    payload: McpTokenCreateRequest,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    raw_token = f"rf_{secrets.token_urlsafe(32)}"
    token_prefix = f"{raw_token[:12]}..."
    now = now_local()
    expires_at = now + timedelta(days=payload.expires_in_days) if payload.expires_in_days else None

    record = McpToken(
        name=payload.name,
        token_prefix=token_prefix,
        token_hash=_hash_token(raw_token),
        scopes=json.dumps(payload.scopes, ensure_ascii=False),
        expires_at=expires_at,
        is_active=True,
        created_by=admin.id,
        created_at=now,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    logger.info("Token MCP criado (id=%s, name=%s, scopes=%s, por=%s).", record.id, record.name, payload.scopes, admin.email)
    return McpTokenCreateResponse(
        id=record.id,
        name=record.name,
        token_prefix=record.token_prefix,
        scopes=_parse_scopes(record.scopes),
        expires_at=record.expires_at,
        last_used_at=record.last_used_at,
        is_active=record.is_active,
        created_at=record.created_at,
        token=raw_token,
    )


@router.delete("/api/mcp/tokens/{token_id}")
def delete_mcp_token(
    token_id: int,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    record = db.query(McpToken).filter(McpToken.id == token_id).first()
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Token MCP não encontrado.",
        )
    db.delete(record)
    db.commit()
    logger.info("Token MCP revogado/excluído (id=%s, por=%s).", token_id, admin.email)
    return {"detail": "Token MCP revogado com sucesso."}


def _rpc_error(rpc_id: Any, code: int, message: str, http_status: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=http_status,
        content={"jsonrpc": "2.0", "id": rpc_id, "error": {"code": code, "message": message}},
    )


@router.post("/mcp")
async def mcp_streamable_http(request: Request, db: Session = Depends(get_db)):
    token_record = _authenticate_mcp_token(request, db)
    scopes = set(_parse_scopes(token_record.scopes))

    try:
        body: Dict[str, Any] = await request.json()
    except Exception:
        return _rpc_error(None, -32700, "JSON inválido na requisição MCP.", http_status=400)

    rpc_id = body.get("id")
    method = body.get("method", "")
    params = body.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": rpc_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": APP_NAME, "version": APP_VERSION},
            },
        }

    if method == "notifications/initialized":
        return JSONResponse(status_code=202, content={"ok": True})

    if method == "ping":
        return {"jsonrpc": "2.0", "id": rpc_id, "result": {}}

    if method == "tools/list":
        allowed_tools = [
            {
                "name": t["name"],
                "description": t["description"],
                "inputSchema": t["inputSchema"],
            }
            for t in MCP_TOOL_DEFINITIONS
            if t["scope"] in scopes
        ]
        return {"jsonrpc": "2.0", "id": rpc_id, "result": {"tools": allowed_tools}}

    if method == "tools/call":
        tool_name = params.get("name", "")
        arguments = params.get("arguments") or {}
        tool_meta = next((t for t in MCP_TOOL_DEFINITIONS if t["name"] == tool_name), None)
        if not tool_meta:
            return _rpc_error(rpc_id, -32601, f"Ferramenta não encontrada: {tool_name}")
        if tool_meta["scope"] not in scopes:
            return _rpc_error(
                rpc_id,
                -32003,
                f"Permissão negada: o token não possui o escopo '{tool_meta['scope']}'.",
            )
        try:
            result = execute_mcp_tool(db, tool_name, arguments)
            return {
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "content": [
                        {"type": "text", "text": json.dumps(result, ensure_ascii=False)}
                    ],
                    "isError": False,
                },
            }
        except ValueError as exc:
            return {
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "content": [{"type": "text", "text": str(exc)}],
                    "isError": True,
                },
            }
        except Exception as exc:
            logger.exception("Erro ao executar ferramenta MCP %s: %s", tool_name, exc)
            return {
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "content": [{"type": "text", "text": "Erro interno ao executar ferramenta MCP."}],
                    "isError": True,
                },
            }

    return _rpc_error(rpc_id, -32601, f"Método MCP não suportado: {method}")
