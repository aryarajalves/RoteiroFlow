import ipaddress
import json
import logging
import socket
from typing import Optional
from urllib.parse import urlparse

import httpx
from sqlalchemy.orm import Session

from app.config import (
    ALLOW_PRIVATE_WEBHOOKS,
    OPENBOT_WEBHOOK_SECRET,
    OPENBOT_WEBHOOK_URL,
)
from app.database import now_local
from app.models import Script, WebhookLog, WebhookSetting

logger = logging.getLogger("roteiroflow.webhook")

WEBHOOK_TIMEOUT_SECONDS = 8.0
MAX_RESPONSE_BODY_CHARS = 2000

AVAILABLE_WEBHOOK_EVENTS = [
    {"key": "script.created", "label": "Roteiro criado"},
    {"key": "script.updated", "label": "Roteiro editado pelo criador"},
    {"key": "script.expert_edited", "label": "Edição sugerida pelo expert"},
    {"key": "script.changes_requested", "label": "Ajuste solicitado pelo expert"},
    {"key": "script.approved", "label": "Roteiro aprovado"},
    {"key": "script.published", "label": "Roteiro publicado"},
    {"key": "script.rejected", "label": "Roteiro reprovado"},
    {"key": "script.status_changed", "label": "Alteração manual de status"},
    {"key": "script.deleted", "label": "Roteiro excluído"},
]
VALID_WEBHOOK_EVENT_KEYS = {item["key"] for item in AVAILABLE_WEBHOOK_EVENTS}
DEFAULT_ENABLED_EVENTS = ["script.approved", "script.published"]


def parse_enabled_events(raw: Optional[str]) -> list[str]:
    if not raw:
        return list(DEFAULT_ENABLED_EVENTS)
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [evt for evt in parsed if evt in VALID_WEBHOOK_EVENT_KEYS]
    except Exception:
        pass
    return list(DEFAULT_ENABLED_EVENTS)


def serialize_enabled_events(events: list[str]) -> str:
    cleaned = [evt for evt in events if evt in VALID_WEBHOOK_EVENT_KEYS]
    unique = list(dict.fromkeys(cleaned))
    return json.dumps(unique, ensure_ascii=False)


def mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 4:
        return "****"
    return f"****{secret[-4:]}"


def validate_webhook_url(url: str) -> None:
    """Valida esquema http(s) e protege contra SSRF para IPs privados/metadata."""
    if not url:
        return
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("URL do webhook deve começar com http:// ou https://.")

    if ALLOW_PRIVATE_WEBHOOKS:
        return

    hostname = parsed.hostname.lower()
    if hostname in {"localhost", "127.0.0.1", "0.0.0.0", "::1"}:
        raise ValueError("URLs locais/loopback estão bloqueadas por segurança.")

    try:
        infos = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if (
                ip.is_private
                or ip.is_loopback
                or ip.is_link_local
                or ip.is_multicast
                or ip.is_reserved
                or ip.is_unspecified
            ):
                raise ValueError("A URL do webhook aponta para um endereço de rede privado/bloqueado.")
    except socket.gaierror:
        # Se DNS não resolver em ambiente offline, ainda validamos formato; no envio o erro será registrado.
        return


def get_or_create_webhook_setting(db: Session) -> WebhookSetting:
    setting = db.query(WebhookSetting).order_by(WebhookSetting.id.asc()).first()
    if not setting:
        setting = WebhookSetting(
            name="OpenBot",
            webhook_url=OPENBOT_WEBHOOK_URL,
            secret_token=OPENBOT_WEBHOOK_SECRET,
            enabled_events=serialize_enabled_events(DEFAULT_ENABLED_EVENTS),
            is_enabled=True,
        )
        db.add(setting)
        db.commit()
        db.refresh(setting)
    return setting


def build_script_event_payload(script: Script, event_type: str, actor: str = "creator") -> dict:
    return {
        "event": event_type,
        "sent_at": now_local().isoformat(),
        "actor": actor,
        "script": {
            "id": script.id,
            "title": script.title,
            "body": script.body,
            "original_body": script.original_body,
            "status": script.status,
            "has_edits": script.body != script.original_body,
            "is_urgent": script.is_urgent,
            "publish_date": script.publish_date.isoformat() if script.publish_date else None,
            "feedback_note": script.feedback_note,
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
        },
    }


def build_script_approved_payload(script: Script, approved_by: str) -> dict:
    return build_script_event_payload(script, event_type="script.approved", actor=approved_by)


def dispatch_webhook(
    db: Session,
    event_type: str,
    payload: dict,
    script_id: Optional[int] = None,
) -> Optional[WebhookLog]:
    """Envia POST para o webhook OpenBot configurado e registra sempre no WebhookLog."""
    setting = get_or_create_webhook_setting(db)
    target_url = (setting.webhook_url or "").strip()

    if not setting.is_enabled or not target_url:
        logger.info(
            "Webhook OpenBot não disparado (enabled=%s, url_configurada=%s, event=%s, script_id=%s).",
            setting.is_enabled,
            bool(target_url),
            event_type,
            script_id,
        )
        return None

    if event_type != "webhook.test":
        enabled_events = parse_enabled_events(setting.enabled_events)
        if event_type not in enabled_events:
            logger.info(
                "Webhook OpenBot ignorado: evento '%s' está desativado nas configurações (script_id=%s).",
                event_type,
                script_id,
            )
            return None

    serialized = json.dumps(payload, ensure_ascii=False)
    headers = {"Content-Type": "application/json", "X-RoteiroFlow-Event": event_type}
    if setting.secret_token:
        headers["X-Webhook-Secret"] = setting.secret_token

    response_status = None
    response_body = None
    success = False
    error_message = None

    try:
        validate_webhook_url(target_url)
        with httpx.Client(timeout=WEBHOOK_TIMEOUT_SECONDS, follow_redirects=False) as client:
            response = client.post(target_url, content=serialized.encode("utf-8"), headers=headers)
            response_status = response.status_code
            response_body = response.text[:MAX_RESPONSE_BODY_CHARS]
            success = 200 <= response.status_code < 300
            if not success:
                error_message = f"Servidor retornou status HTTP {response.status_code}."
    except ValueError as exc:
        error_message = str(exc)
        logger.warning("Webhook bloqueado pela validação SSRF (event=%s, script_id=%s): %s", event_type, script_id, exc)
    except Exception as exc:
        error_message = f"Falha ao conectar no OpenBot: {exc}"
        logger.error("Erro ao disparar webhook (event=%s, script_id=%s): %s", event_type, script_id, exc)

    log = WebhookLog(
        script_id=script_id,
        event_type=event_type,
        target_url=target_url,
        request_payload=serialized,
        response_status=response_status,
        response_body=response_body,
        success=success,
        error_message=error_message,
        created_at=now_local(),
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log
