import logging
import math

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database import get_db, now_local
from app.models import WebhookLog
from app.schemas import (
    PaginatedWebhookLogsResponse,
    WebhookSettingResponse,
    WebhookSettingUpdate,
    WebhookTestResponse,
)
from app.services.auth_service import get_current_user
from app.services.webhook_service import (
    AVAILABLE_WEBHOOK_EVENTS,
    dispatch_webhook,
    get_or_create_webhook_setting,
    mask_secret,
    parse_enabled_events,
    serialize_enabled_events,
    validate_webhook_url,
)

logger = logging.getLogger("roteiroflow.settings")

router = APIRouter(
    prefix="/api/settings",
    tags=["Configurações e OpenBot"],
    dependencies=[Depends(get_current_user)],
)


def _setting_to_response(setting) -> WebhookSettingResponse:
    return WebhookSettingResponse(
        id=setting.id,
        name=setting.name,
        webhook_url=setting.webhook_url,
        has_secret=bool(setting.secret_token),
        secret_preview=mask_secret(setting.secret_token),
        is_enabled=setting.is_enabled,
        enabled_events=parse_enabled_events(setting.enabled_events),
        available_events=AVAILABLE_WEBHOOK_EVENTS,
        updated_at=setting.updated_at,
    )


@router.get("/webhook", response_model=WebhookSettingResponse)
def get_webhook_settings(db: Session = Depends(get_db)):
    return _setting_to_response(get_or_create_webhook_setting(db))


@router.put("/webhook", response_model=WebhookSettingResponse)
def update_webhook_settings(payload: WebhookSettingUpdate, db: Session = Depends(get_db)):
    try:
        validate_webhook_url(payload.webhook_url)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    setting = get_or_create_webhook_setting(db)
    setting.name = payload.name
    setting.webhook_url = payload.webhook_url
    setting.is_enabled = payload.is_enabled
    if payload.enabled_events is not None:
        setting.enabled_events = serialize_enabled_events(payload.enabled_events)
    if payload.clear_secret:
        setting.secret_token = ""
    elif payload.secret_token:
        setting.secret_token = payload.secret_token.strip()
    setting.updated_at = now_local()
    db.commit()
    db.refresh(setting)

    logger.info(
        "Configuração do webhook atualizada (enabled=%s, url_set=%s, events=%s).",
        setting.is_enabled,
        bool(setting.webhook_url),
        len(parse_enabled_events(setting.enabled_events)),
    )
    return _setting_to_response(setting)


@router.post("/webhook/test", response_model=WebhookTestResponse)
def test_webhook(db: Session = Depends(get_db)):
    setting = get_or_create_webhook_setting(db)
    if not setting.webhook_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Informe e salve a URL do webhook do OpenBot antes de testar.",
        )

    payload = {
        "event": "webhook.test",
        "sent_at": now_local().isoformat(),
        "message": "Teste de integração do RoteiroFlow com o OpenBot.",
    }
    log = dispatch_webhook(db=db, event_type="webhook.test", payload=payload, script_id=None)
    if not log:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ative a integração do webhook antes de disparar o teste.",
        )

    return WebhookTestResponse(
        success=log.success,
        status_code=log.response_status,
        message="Webhook respondido com sucesso." if log.success else (log.error_message or "Falha no teste do webhook."),
        log=log,
    )


@router.get("/webhook/logs", response_model=PaginatedWebhookLogsResponse)
def list_webhook_logs(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(WebhookLog)
    total = query.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    items = (
        query.order_by(desc(WebhookLog.created_at), desc(WebhookLog.id))
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedWebhookLogsResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )
