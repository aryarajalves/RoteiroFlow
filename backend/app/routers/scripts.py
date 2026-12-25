import logging
import math
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import asc, desc, func, or_
from sqlalchemy.orm import Session, joinedload

from app.config import MAX_IMAGES_PER_SCRIPT
from app.database import get_db, now_local
from app.models import Script, ScriptImage, ScriptStatus, ScriptVersion
from app.schemas import (
    BulkDeleteRequest,
    PaginatedScriptsResponse,
    ScriptCreate,
    ScriptDetailResponse,
    ScriptExpertEditRequest,
    ScriptImageResponse,
    ScriptListItem,
    ScriptNoteRequest,
    ScriptStatusChangeRequest,
    ScriptUpdate,
)
from app.services.auth_service import get_current_user
from app.services.diff_service import compute_word_diff
from app.services.upload_service import (
    delete_stored_image,
    resolve_image_path,
    save_validated_image,
)
from app.services.webhook_service import (
    build_script_event_payload,
    dispatch_webhook,
)

logger = logging.getLogger("roteiroflow.scripts")

router = APIRouter(
    prefix="/api/scripts",
    tags=["Roteiros"],
    dependencies=[Depends(get_current_user)],
)


def _image_to_response(img: ScriptImage) -> ScriptImageResponse:
    return ScriptImageResponse(
        id=img.id,
        original_name=img.original_name,
        content_type=img.content_type,
        size_bytes=img.size_bytes,
        url=f"/api/scripts/{img.script_id}/images/{img.id}/file",
        created_at=img.created_at,
    )


def _script_to_list_item(script: Script) -> ScriptListItem:
    preview = " ".join(script.body.split())
    if len(preview) > 140:
        preview = preview[:137].rstrip() + "..."
    first_img = script.images[0] if script.images else None
    return ScriptListItem(
        id=script.id,
        title=script.title,
        body_preview=preview,
        status=script.status,
        is_urgent=script.is_urgent,
        publish_date=script.publish_date,
        has_edits=script.body != script.original_body,
        images_count=len(script.images),
        first_image_url=f"/api/scripts/{script.id}/images/{first_img.id}/file" if first_img else None,
        last_edited_by=script.last_edited_by,
        feedback_note=script.feedback_note,
        created_at=script.created_at,
        updated_at=script.updated_at,
        approved_at=script.approved_at,
        published_at=script.published_at,
    )


def _script_to_detail(script: Script) -> ScriptDetailResponse:
    diff_segments, diff_summary = compute_word_diff(script.original_body, script.body)
    return ScriptDetailResponse(
        id=script.id,
        title=script.title,
        body=script.body,
        original_body=script.original_body,
        status=script.status,
        is_urgent=script.is_urgent,
        publish_date=script.publish_date,
        has_edits=script.body != script.original_body,
        last_edited_by=script.last_edited_by,
        feedback_note=script.feedback_note,
        created_at=script.created_at,
        updated_at=script.updated_at,
        approved_at=script.approved_at,
        published_at=script.published_at,
        images=[_image_to_response(img) for img in script.images],
        versions=script.versions,
        diff_segments=diff_segments,
        diff_summary=diff_summary,
    )


def _get_script_or_404(db: Session, script_id: int) -> Script:
    script = (
        db.query(Script)
        .options(
            joinedload(Script.images),
            joinedload(Script.versions),
        )
        .filter(Script.id == script_id)
        .first()
    )
    if not script:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roteiro não encontrado.",
        )
    return script


def _add_version(db: Session, script: Script, author_role: str, summary: str) -> None:
    max_num = (
        db.query(func.max(ScriptVersion.version_number))
        .filter(ScriptVersion.script_id == script.id)
        .scalar()
        or 0
    )
    version = ScriptVersion(
        script_id=script.id,
        version_number=max_num + 1,
        author_role=author_role,
        title=script.title,
        body=script.body,
        summary=summary[:255],
        created_at=now_local(),
    )
    db.add(version)


def _emit_script_event(db: Session, event_type: str, script_id: int, actor: str = "creator") -> None:
    refreshed = _get_script_or_404(db, script_id)
    payload = build_script_event_payload(refreshed, event_type=event_type, actor=actor)
    dispatch_webhook(db=db, event_type=event_type, payload=payload, script_id=refreshed.id)


@router.get("", response_model=PaginatedScriptsResponse)
def list_scripts(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=120),
    status_filter: Optional[str] = Query(None, alias="status", max_length=32),
    urgent_only: bool = Query(False),
    db: Session = Depends(get_db),
):
    query = db.query(Script).options(joinedload(Script.images))

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(or_(Script.title.ilike(pattern), Script.body.ilike(pattern)))

    if status_filter and status_filter != "all":
        valid_statuses = {s.value for s in ScriptStatus}
        if status_filter not in valid_statuses:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Filtro de status inválido.",
            )
        query = query.filter(Script.status == status_filter)

    if urgent_only:
        query = query.filter(Script.is_urgent.is_(True))

    total = query.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1

    # Ordenação determinística: urgentes primeiro, data de publicação mais próxima, mais recentes, id no desempate
    scripts = (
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

    counts_rows = (
        db.query(Script.status, func.count(Script.id))
        .group_by(Script.status)
        .all()
    )
    counts_by_status = {s.value: 0 for s in ScriptStatus}
    for st, cnt in counts_rows:
        counts_by_status[st] = cnt
    urgent_count = db.query(func.count(Script.id)).filter(Script.is_urgent.is_(True)).scalar() or 0
    counts_by_status["urgent"] = urgent_count
    counts_by_status["all"] = sum(v for k, v in counts_rows) if counts_rows else 0

    return PaginatedScriptsResponse(
        items=[_script_to_list_item(s) for s in scripts],
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
        counts_by_status=counts_by_status,
    )


@router.post("", response_model=ScriptDetailResponse, status_code=status.HTTP_201_CREATED)
def create_script(payload: ScriptCreate, db: Session = Depends(get_db)):
    now = now_local()
    script = Script(
        title=payload.title,
        body=payload.body,
        original_body=payload.body,
        status=ScriptStatus.pending_approval.value,
        is_urgent=payload.is_urgent,
        publish_date=payload.publish_date,
        last_edited_by="creator",
        created_at=now,
        updated_at=now,
    )
    db.add(script)
    db.flush()
    _add_version(db, script, "creator", "Roteiro criado")
    db.commit()
    _emit_script_event(db, "script.created", script.id, actor="creator")
    logger.info("Roteiro criado (id=%s, urgent=%s).", script.id, script.is_urgent)
    return _script_to_detail(_get_script_or_404(db, script.id))


@router.get("/{script_id}", response_model=ScriptDetailResponse)
def get_script(script_id: int, db: Session = Depends(get_db)):
    return _script_to_detail(_get_script_or_404(db, script_id))


@router.put("/{script_id}", response_model=ScriptDetailResponse)
def update_script(script_id: int, payload: ScriptUpdate, db: Session = Depends(get_db)):
    script = _get_script_or_404(db, script_id)
    changed = False

    if payload.title is not None and payload.title != script.title:
        script.title = payload.title
        changed = True
    if payload.body is not None and payload.body != script.body:
        script.body = payload.body
        script.original_body = payload.body
        script.last_edited_by = "creator"
        changed = True
    if payload.is_urgent is not None:
        script.is_urgent = payload.is_urgent
    if "publish_date" in payload.model_fields_set:
        script.publish_date = payload.publish_date

    if payload.resend_to_expert:
        script.status = ScriptStatus.pending_approval.value
        script.feedback_note = None
        script.approved_at = None
        script.last_edited_by = "creator"
        changed = True

    script.updated_at = now_local()
    if changed:
        summary = "Atualizado e reenviado ao expert" if payload.resend_to_expert else "Editado pelo criador"
        _add_version(db, script, "creator", summary)

    db.commit()
    if changed:
        _emit_script_event(db, "script.updated", script.id, actor="creator")
    logger.info("Roteiro atualizado pelo criador (id=%s, resend=%s).", script.id, payload.resend_to_expert)
    return _script_to_detail(_get_script_or_404(db, script.id))


@router.post("/{script_id}/expert-edit", response_model=ScriptDetailResponse)
def expert_edit_script(
    script_id: int,
    payload: ScriptExpertEditRequest,
    db: Session = Depends(get_db),
):
    script = _get_script_or_404(db, script_id)

    if payload.title:
        script.title = payload.title
    script.body = payload.body
    script.feedback_note = payload.feedback_note
    script.status = ScriptStatus.expert_edited.value
    script.last_edited_by = "expert"
    script.approved_at = None
    script.updated_at = now_local()

    _add_version(db, script, "expert", "Editado pelo expert (aguardando revisão do criador)")
    db.commit()
    _emit_script_event(db, "script.expert_edited", script.id, actor="expert")
    logger.info("Roteiro editado pelo expert (id=%s).", script.id)
    return _script_to_detail(_get_script_or_404(db, script.id))


@router.post("/{script_id}/approve", response_model=ScriptDetailResponse)
def approve_script(
    script_id: int,
    approved_by: str = Query("expert", pattern="^(expert|creator)$"),
    db: Session = Depends(get_db),
):
    script = _get_script_or_404(db, script_id)
    now = now_local()
    script.status = ScriptStatus.approved.value
    script.approved_at = now
    script.updated_at = now

    summary = (
        "Edição do expert aprovada pelo criador"
        if approved_by == "creator"
        else "Aprovado direto pelo expert"
    )
    _add_version(db, script, approved_by, summary)
    db.commit()
    _emit_script_event(db, "script.approved", script_id, actor=approved_by)
    logger.info("Roteiro aprovado (id=%s, por=%s).", script_id, approved_by)
    return _script_to_detail(_get_script_or_404(db, script_id))


@router.post("/{script_id}/publish", response_model=ScriptDetailResponse)
def publish_script(script_id: int, db: Session = Depends(get_db)):
    script = _get_script_or_404(db, script_id)
    if script.status == ScriptStatus.published.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Este roteiro já está marcado como publicado.",
        )
    if script.status != ScriptStatus.approved.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Apenas roteiros aprovados podem ser publicados.",
        )

    now = now_local()
    script.status = ScriptStatus.published.value
    script.published_at = now
    script.updated_at = now
    _add_version(db, script, "creator", "Roteiro publicado")
    db.commit()
    _emit_script_event(db, "script.published", script_id, actor="creator")
    logger.info("Roteiro publicado (id=%s).", script_id)
    return _script_to_detail(_get_script_or_404(db, script_id))


_STATUS_LABELS = {
    "pending_approval": "Aguardando aprovação",
    "expert_edited": "Edição do expert",
    "changes_requested": "Ajuste solicitado",
    "approved": "Aprovado",
    "published": "Publicado",
    "rejected": "Reprovado",
}


@router.post("/{script_id}/status", response_model=ScriptDetailResponse)
def change_script_status(
    script_id: int,
    payload: ScriptStatusChangeRequest,
    db: Session = Depends(get_db),
):
    script = _get_script_or_404(db, script_id)
    old_status = script.status
    new_status = payload.status
    if old_status == new_status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="O roteiro já está neste status.",
        )

    now = now_local()
    script.status = new_status
    if payload.feedback_note is not None:
        script.feedback_note = payload.feedback_note

    if new_status == ScriptStatus.approved.value:
        script.approved_at = now
        script.published_at = None
    elif new_status == ScriptStatus.published.value:
        if not script.approved_at:
            script.approved_at = now
        script.published_at = now
    else:
        script.approved_at = None
        script.published_at = None

    script.updated_at = now
    summary = (
        f"Status alterado: {_STATUS_LABELS.get(old_status, old_status)} "
        f"→ {_STATUS_LABELS.get(new_status, new_status)}"
    )
    _add_version(db, script, "creator", summary)
    db.commit()

    if new_status in {ScriptStatus.approved.value, ScriptStatus.published.value}:
        _emit_script_event(db, f"script.{new_status}", script_id, actor="creator")
    _emit_script_event(db, "script.status_changed", script_id, actor="creator")

    logger.info("Status alterado manualmente (id=%s, de=%s, para=%s).", script_id, old_status, new_status)
    return _script_to_detail(_get_script_or_404(db, script_id))


@router.post("/{script_id}/request-changes", response_model=ScriptDetailResponse)
def request_changes(
    script_id: int,
    payload: ScriptNoteRequest,
    db: Session = Depends(get_db),
):
    script = _get_script_or_404(db, script_id)
    script.status = ScriptStatus.changes_requested.value
    script.feedback_note = payload.feedback_note
    script.last_edited_by = "expert"
    script.approved_at = None
    script.updated_at = now_local()
    _add_version(db, script, "expert", "Ajustes solicitados pelo expert")
    db.commit()
    _emit_script_event(db, "script.changes_requested", script_id, actor="expert")
    logger.info("Ajustes solicitados no roteiro (id=%s).", script_id)
    return _script_to_detail(_get_script_or_404(db, script_id))


@router.post("/{script_id}/reject", response_model=ScriptDetailResponse)
def reject_script(
    script_id: int,
    payload: ScriptNoteRequest,
    db: Session = Depends(get_db),
):
    script = _get_script_or_404(db, script_id)
    script.status = ScriptStatus.rejected.value
    script.feedback_note = payload.feedback_note
    script.last_edited_by = "expert"
    script.approved_at = None
    script.updated_at = now_local()
    _add_version(db, script, "expert", "Reprovado pelo expert")
    db.commit()
    _emit_script_event(db, "script.rejected", script_id, actor="expert")
    logger.info("Roteiro reprovado (id=%s).", script_id)
    return _script_to_detail(_get_script_or_404(db, script_id))


@router.delete("/{script_id}")
def delete_script(script_id: int, db: Session = Depends(get_db)):
    script = _get_script_or_404(db, script_id)
    deleted_payload = build_script_event_payload(script, event_type="script.deleted", actor="creator")
    filenames = [img.stored_filename for img in script.images]
    db.delete(script)
    db.commit()
    for fname in filenames:
        delete_stored_image(fname)
    dispatch_webhook(db=db, event_type="script.deleted", payload=deleted_payload, script_id=None)
    logger.info("Roteiro excluído (id=%s).", script_id)
    return {"detail": "Roteiro excluído com sucesso."}


@router.post("/bulk-delete")
def bulk_delete_scripts(payload: BulkDeleteRequest, db: Session = Depends(get_db)):
    scripts = (
        db.query(Script)
        .options(joinedload(Script.images))
        .filter(Script.id.in_(payload.ids))
        .all()
    )
    if not scripts:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Nenhum roteiro encontrado para exclusão.",
        )

    filenames = [img.stored_filename for s in scripts for img in s.images]
    deleted_count = len(scripts)
    for script in scripts:
        db.delete(script)
    db.commit()

    for fname in filenames:
        delete_stored_image(fname)

    logger.info("Exclusão em lote concluída (quantidade=%s).", deleted_count)
    return {"detail": f"{deleted_count} roteiro(s) excluído(s) com sucesso.", "deleted_count": deleted_count}


@router.post("/{script_id}/images", response_model=List[ScriptImageResponse], status_code=status.HTTP_201_CREATED)
async def upload_script_images(
    script_id: int,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    script = _get_script_or_404(db, script_id)
    if len(script.images) + len(files) > MAX_IMAGES_PER_SCRIPT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cada roteiro pode ter no máximo {MAX_IMAGES_PER_SCRIPT} imagens.",
        )

    created_records: List[ScriptImage] = []
    for upload in files:
        stored_name, original_name, content_type, size_bytes = await save_validated_image(upload)
        record = ScriptImage(
            script_id=script.id,
            stored_filename=stored_name,
            original_name=original_name,
            content_type=content_type,
            size_bytes=size_bytes,
            created_at=now_local(),
        )
        db.add(record)
        created_records.append(record)

    script.updated_at = now_local()
    db.commit()
    for rec in created_records:
        db.refresh(rec)

    return [_image_to_response(rec) for rec in created_records]


@router.get("/{script_id}/images/{image_id}/file")
def get_script_image_file(script_id: int, image_id: int, db: Session = Depends(get_db)):
    img = (
        db.query(ScriptImage)
        .filter(ScriptImage.id == image_id, ScriptImage.script_id == script_id)
        .first()
    )
    if not img:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Imagem não encontrada.",
        )
    path = resolve_image_path(img.stored_filename)
    return FileResponse(path=path, media_type=img.content_type)


@router.delete("/{script_id}/images/{image_id}")
def delete_script_image(script_id: int, image_id: int, db: Session = Depends(get_db)):
    img = (
        db.query(ScriptImage)
        .filter(ScriptImage.id == image_id, ScriptImage.script_id == script_id)
        .first()
    )
    if not img:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Imagem não encontrada.",
        )
    stored_filename = img.stored_filename
    db.delete(img)
    db.commit()
    delete_stored_image(stored_filename)
    return {"detail": "Imagem removida com sucesso."}
