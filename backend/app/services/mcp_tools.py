import base64
import logging
import os
import uuid
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import asc, desc, func, or_
from sqlalchemy.orm import Session, joinedload

from app.config import MAX_IMAGES_PER_SCRIPT, MAX_IMAGE_SIZE_BYTES, UPLOAD_DIR
from app.database import now_local
from app.models import Script, ScriptImage, ScriptStatus, ScriptVersion
from app.services.diff_service import compute_word_diff
from app.services.upload_service import (
    ALLOWED_CONTENT_TYPES,
    ALLOWED_EXTENSIONS,
    BLOCKED_EXTENSIONS,
    _matches_magic_bytes,
)
from app.services.webhook_service import (
    build_script_event_payload,
    dispatch_webhook,
    validate_webhook_url,
)

logger = logging.getLogger("roteiroflow.mcp.tools")

MCP_SCOPES = [
    {"key": "scripts:read", "label": "Leitura", "description": "Listar, ler roteiros, diff, histórico e resumo da fila"},
    {"key": "scripts:write", "label": "Criação e edição", "description": "Criar, atualizar roteiros e anexar imagens (URL ou base64)"},
    {"key": "scripts:status", "label": "Status", "description": "Avançar ou retroceder status (dispara webhooks ativos)"},
]
VALID_MCP_SCOPES = {item["key"] for item in MCP_SCOPES}

_VALID_STATUSES = {s.value for s in ScriptStatus}
_STATUS_LABELS = {
    "pending_approval": "Aguardando aprovação",
    "expert_edited": "Edição do expert",
    "changes_requested": "Ajuste solicitado",
    "approved": "Aprovado",
    "published": "Publicado",
    "rejected": "Reprovado",
}

MCP_TOOL_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "name": "listar_roteiros",
        "scope": "scripts:read",
        "description": "Lista roteiros com paginação e filtros opcionais por status, urgência ou busca textual.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "page": {"type": "integer", "minimum": 1, "default": 1},
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
                "status": {"type": "string", "enum": ["all", *sorted(_VALID_STATUSES)]},
                "urgent_only": {"type": "boolean", "default": False},
                "search": {"type": "string", "maxLength": 120},
            },
        },
    },
    {
        "name": "obter_roteiro",
        "scope": "scripts:read",
        "description": "Retorna detalhes completos de um roteiro, incluindo imagens e diff entre texto original e atual.",
        "inputSchema": {
            "type": "object",
            "required": ["script_id"],
            "properties": {"script_id": {"type": "integer"}},
        },
    },
    {
        "name": "listar_historico_roteiro",
        "scope": "scripts:read",
        "description": "Retorna todas as versões registradas de um roteiro.",
        "inputSchema": {
            "type": "object",
            "required": ["script_id"],
            "properties": {"script_id": {"type": "integer"}},
        },
    },
    {
        "name": "resumo_fila",
        "scope": "scripts:read",
        "description": "Retorna a contagem de roteiros por status e total de urgentes.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "criar_roteiro",
        "scope": "scripts:write",
        "description": "Cria um novo roteiro na fila como 'pending_approval' (Aguardando aprovação).",
        "inputSchema": {
            "type": "object",
            "required": ["title", "body"],
            "properties": {
                "title": {"type": "string", "minLength": 1, "maxLength": 200},
                "body": {"type": "string", "minLength": 1, "maxLength": 50000},
                "publish_date": {"type": "string", "description": "Data YYYY-MM-DD"},
                "is_urgent": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "atualizar_roteiro",
        "scope": "scripts:write",
        "description": "Atualiza título, texto, data de publicação ou urgência de um roteiro existente.",
        "inputSchema": {
            "type": "object",
            "required": ["script_id"],
            "properties": {
                "script_id": {"type": "integer"},
                "title": {"type": "string", "maxLength": 200},
                "body": {"type": "string", "maxLength": 50000},
                "publish_date": {"type": "string", "description": "Data YYYY-MM-DD"},
                "is_urgent": {"type": "boolean"},
                "resend_to_expert": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "anexar_imagem_roteiro",
        "scope": "scripts:write",
        "description": "Anexa imagem (PNG/JPG/WEBP/GIF, máx. 5 MB) via URL pública segura OU base64.",
        "inputSchema": {
            "type": "object",
            "required": ["script_id"],
            "properties": {
                "script_id": {"type": "integer"},
                "filename": {"type": "string", "default": "imagem.png"},
                "image_url": {"type": "string", "description": "URL pública http(s) da imagem"},
                "image_base64": {"type": "string", "description": "Conteúdo base64 da imagem"},
                "content_type": {"type": "string", "default": "image/png"},
            },
        },
    },
    {
        "name": "alterar_status_roteiro",
        "scope": "scripts:status",
        "description": "Altera o status de um roteiro (avançar ou retroceder) e dispara webhooks ativos.",
        "inputSchema": {
            "type": "object",
            "required": ["script_id", "status"],
            "properties": {
                "script_id": {"type": "integer"},
                "status": {"type": "string", "enum": sorted(_VALID_STATUSES)},
                "feedback_note": {"type": "string", "maxLength": 2000},
            },
        },
    },
]


def _get_script(db: Session, script_id: int) -> Script:
    script = (
        db.query(Script)
        .options(joinedload(Script.images), joinedload(Script.versions))
        .filter(Script.id == script_id)
        .first()
    )
    if not script:
        raise ValueError("Roteiro não encontrado.")
    return script


def _add_version(db: Session, script: Script, author_role: str, summary: str) -> None:
    max_num = (
        db.query(func.max(ScriptVersion.version_number))
        .filter(ScriptVersion.script_id == script.id)
        .scalar()
        or 0
    )
    db.add(
        ScriptVersion(
            script_id=script.id,
            version_number=max_num + 1,
            author_role=author_role,
            title=script.title,
            body=script.body,
            summary=summary[:255],
            created_at=now_local(),
        )
    )


def _emit(db: Session, event_type: str, script_id: int, actor: str = "mcp") -> None:
    refreshed = _get_script(db, script_id)
    payload = build_script_event_payload(refreshed, event_type=event_type, actor=actor)
    dispatch_webhook(db=db, event_type=event_type, payload=payload, script_id=refreshed.id)


def _serialize_script(script: Script, include_diff: bool = False) -> dict:
    data = {
        "id": script.id,
        "title": script.title,
        "body": script.body,
        "original_body": script.original_body,
        "status": script.status,
        "is_urgent": script.is_urgent,
        "publish_date": script.publish_date.isoformat() if script.publish_date else None,
        "has_edits": script.body != script.original_body,
        "feedback_note": script.feedback_note,
        "created_at": script.created_at.isoformat(),
        "updated_at": script.updated_at.isoformat(),
        "approved_at": script.approved_at.isoformat() if script.approved_at else None,
        "published_at": script.published_at.isoformat() if script.published_at else None,
        "images": [
            {
                "id": img.id,
                "original_name": img.original_name,
                "content_type": img.content_type,
                "url": f"/api/scripts/{script.id}/images/{img.id}/file",
            }
            for img in script.images
        ],
    }
    if include_diff:
        segments, summary = compute_word_diff(script.original_body, script.body)
        data["diff_segments"] = segments
        data["diff_summary"] = summary
    return data


def _save_raw_image(raw_bytes: bytes, filename: str, content_type: str) -> tuple[str, str, str, int]:
    safe_name = os.path.basename((filename or "imagem.png").strip())[:255] or "imagem.png"
    ext = Path(safe_name).suffix.lower()
    if not ext and content_type in ALLOWED_CONTENT_TYPES:
        ext = ALLOWED_CONTENT_TYPES[content_type]
        safe_name = f"{safe_name}{ext}"

    if ext in BLOCKED_EXTENSIONS or ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Formato de imagem não suportado. Use PNG, JPG, WEBP ou GIF.")

    normalized_ct = (content_type or "").lower().strip()
    if normalized_ct not in ALLOWED_CONTENT_TYPES:
        raise ValueError("Content-Type de imagem inválido. Use image/png, image/jpeg, image/webp ou image/gif.")

    if not raw_bytes or len(raw_bytes) > MAX_IMAGE_SIZE_BYTES:
        raise ValueError(f"Imagem inválida ou excede {MAX_IMAGE_SIZE_BYTES // (1024 * 1024)} MB.")

    if not _matches_magic_bytes(raw_bytes[:32], ext):
        raise ValueError("O conteúdo do arquivo não corresponde a uma imagem válida.")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid.uuid4().hex}{ext}"
    dest = (UPLOAD_DIR / stored_filename).resolve()
    if UPLOAD_DIR not in dest.parents:
        raise ValueError("Caminho de destino inválido.")

    dest.write_bytes(raw_bytes)
    return stored_filename, safe_name, normalized_ct, len(raw_bytes)


def _parse_date_optional(raw: Optional[str]) -> Optional[date]:
    if not raw:
        return None
    return date.fromisoformat(raw.strip()[:10])


def execute_mcp_tool(db: Session, name: str, args: Dict[str, Any]) -> Any:
    if name == "listar_roteiros":
        page = max(1, int(args.get("page", 1)))
        limit = min(100, max(1, int(args.get("limit", 20))))
        query = db.query(Script).options(joinedload(Script.images))
        status_filter = args.get("status")
        if status_filter and status_filter != "all":
            if status_filter not in _VALID_STATUSES:
                raise ValueError("Status inválido.")
            query = query.filter(Script.status == status_filter)
        if args.get("urgent_only"):
            query = query.filter(Script.is_urgent.is_(True))
        search = (args.get("search") or "").strip()
        if search:
            pat = f"%{search}%"
            query = query.filter(or_(Script.title.ilike(pat), Script.body.ilike(pat)))
        total = query.count()
        items = (
            query.order_by(
                desc(Script.is_urgent),
                Script.publish_date.is_(None),
                asc(Script.publish_date),
                desc(Script.created_at),
                desc(Script.id),
            )
            .offset((page - 1) * limit)
            .limit(limit)
            .all()
        )
        return {
            "total": total,
            "page": page,
            "limit": limit,
            "items": [_serialize_script(s) for s in items],
        }

    if name == "obter_roteiro":
        return _serialize_script(_get_script(db, int(args["script_id"])), include_diff=True)

    if name == "listar_historico_roteiro":
        script = _get_script(db, int(args["script_id"]))
        return {
            "script_id": script.id,
            "versions": [
                {
                    "version_number": v.version_number,
                    "author_role": v.author_role,
                    "title": v.title,
                    "body": v.body,
                    "summary": v.summary,
                    "created_at": v.created_at.isoformat(),
                }
                for v in script.versions
            ],
        }

    if name == "resumo_fila":
        rows = db.query(Script.status, func.count(Script.id)).group_by(Script.status).all()
        counts = {s.value: 0 for s in ScriptStatus}
        for st, cnt in rows:
            counts[st] = cnt
        counts["urgent"] = db.query(func.count(Script.id)).filter(Script.is_urgent.is_(True)).scalar() or 0
        counts["total"] = sum(cnt for _, cnt in rows) if rows else 0
        return counts

    if name == "criar_roteiro":
        title = (args.get("title") or "").strip()
        body = (args.get("body") or "").strip()
        if not title or not body:
            raise ValueError("title e body são obrigatórios.")
        now = now_local()
        script = Script(
            title=title[:200],
            body=body[:50000],
            original_body=body[:50000],
            status=ScriptStatus.pending_approval.value,
            is_urgent=bool(args.get("is_urgent", False)),
            publish_date=_parse_date_optional(args.get("publish_date")),
            last_edited_by="mcp",
            created_at=now,
            updated_at=now,
        )
        db.add(script)
        db.flush()
        _add_version(db, script, "mcp", "Roteiro criado via MCP")
        db.commit()
        _emit(db, "script.created", script.id, actor="mcp")
        return _serialize_script(_get_script(db, script.id))

    if name == "atualizar_roteiro":
        script = _get_script(db, int(args["script_id"]))
        if args.get("title"):
            script.title = str(args["title"]).strip()[:200]
        if args.get("body"):
            new_body = str(args["body"]).strip()[:50000]
            script.body = new_body
            script.original_body = new_body
        if "is_urgent" in args and args["is_urgent"] is not None:
            script.is_urgent = bool(args["is_urgent"])
        if "publish_date" in args:
            script.publish_date = _parse_date_optional(args.get("publish_date"))
        if args.get("resend_to_expert"):
            script.status = ScriptStatus.pending_approval.value
            script.approved_at = None
            script.published_at = None
        script.last_edited_by = "mcp"
        script.updated_at = now_local()
        _add_version(db, script, "mcp", "Roteiro atualizado via MCP")
        db.commit()
        _emit(db, "script.updated", script.id, actor="mcp")
        return _serialize_script(_get_script(db, script.id))

    if name == "anexar_imagem_roteiro":
        script = _get_script(db, int(args["script_id"]))
        if len(script.images) >= MAX_IMAGES_PER_SCRIPT:
            raise ValueError(f"Limite máximo de {MAX_IMAGES_PER_SCRIPT} imagens atingido.")
        image_url = (args.get("image_url") or "").strip()
        image_b64 = (args.get("image_base64") or "").strip()
        filename = args.get("filename") or "imagem.png"
        content_type = args.get("content_type") or "image/png"

        if image_url:
            validate_webhook_url(image_url)
            with httpx.Client(timeout=10.0, follow_redirects=False) as client:
                resp = client.get(image_url)
                if resp.status_code != 200:
                    raise ValueError(f"Não foi possível baixar a imagem (HTTP {resp.status_code}).")
                raw_bytes = resp.content
                header_ct = resp.headers.get("content-type", "").split(";")[0].strip()
                if header_ct:
                    content_type = header_ct
                if not Path(filename).suffix:
                    url_ext = Path(image_url.split("?")[0]).suffix.lower()
                    if url_ext in ALLOWED_EXTENSIONS:
                        filename = f"{filename}{url_ext}"
        elif image_b64:
            if "," in image_b64 and image_b64.startswith("data:"):
                image_b64 = image_b64.split(",", 1)[1]
            raw_bytes = base64.b64decode(image_b64, validate=True)
        else:
            raise ValueError("Informe image_url ou image_base64.")

        stored_name, safe_name, norm_ct, size_bytes = _save_raw_image(raw_bytes, filename, content_type)
        rec = ScriptImage(
            script_id=script.id,
            stored_filename=stored_name,
            original_name=safe_name,
            content_type=norm_ct,
            size_bytes=size_bytes,
            created_at=now_local(),
        )
        db.add(rec)
        script.updated_at = now_local()
        db.commit()
        db.refresh(rec)
        return {
            "id": rec.id,
            "original_name": rec.original_name,
            "content_type": rec.content_type,
            "size_bytes": rec.size_bytes,
            "url": f"/api/scripts/{script.id}/images/{rec.id}/file",
        }

    if name == "alterar_status_roteiro":
        script = _get_script(db, int(args["script_id"]))
        new_status = args.get("status")
        if new_status not in _VALID_STATUSES:
            raise ValueError("Status inválido.")
        old_status = script.status
        now = now_local()
        script.status = new_status
        if args.get("feedback_note") is not None:
            script.feedback_note = str(args["feedback_note"]).strip()[:2000] or None
        if new_status == ScriptStatus.approved.value:
            script.approved_at = now
            script.published_at = None
        elif new_status == ScriptStatus.published.value:
            script.approved_at = script.approved_at or now
            script.published_at = now
        else:
            script.approved_at = None
            script.published_at = None
        script.updated_at = now
        _add_version(
            db,
            script,
            "mcp",
            f"Status via MCP: {_STATUS_LABELS.get(old_status, old_status)} → {_STATUS_LABELS.get(new_status, new_status)}",
        )
        db.commit()
        if new_status in {ScriptStatus.approved.value, ScriptStatus.published.value}:
            _emit(db, f"script.{new_status}", script.id, actor="mcp")
        _emit(db, "script.status_changed", script.id, actor="mcp")
        return _serialize_script(_get_script(db, script.id))

    raise ValueError(f"Ferramenta MCP desconhecida: {name}")
