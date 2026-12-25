import logging
import os
import uuid
from pathlib import Path
from typing import Tuple

from fastapi import HTTPException, UploadFile, status

from app.config import MAX_IMAGE_SIZE_BYTES, UPLOAD_DIR

logger = logging.getLogger("roteiroflow.upload")

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
ALLOWED_CONTENT_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
BLOCKED_EXTENSIONS = {".svg", ".html", ".htm", ".xml", ".js", ".php"}


def _matches_magic_bytes(header: bytes, ext: str) -> bool:
    if ext == ".png":
        return header.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in {".jpg", ".jpeg"}:
        return header.startswith(b"\xff\xd8\xff")
    if ext == ".gif":
        return header.startswith(b"GIF87a") or header.startswith(b"GIF89a")
    if ext == ".webp":
        return len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    return False


async def save_validated_image(upload: UploadFile) -> Tuple[str, str, str, int]:
    """Valida extensão, MIME, magic bytes e tamanho, salvando com nome UUID."""
    raw_name = (upload.filename or "imagem.png").strip()
    safe_original_name = os.path.basename(raw_name)[:255] or "imagem.png"
    ext = Path(safe_original_name).suffix.lower()

    if ext in BLOCKED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tipo de arquivo bloqueado por segurança (use PNG, JPG, WEBP ou GIF).",
        )

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Formato de imagem não suportado. Envie PNG, JPG, WEBP ou GIF.",
        )

    content_type = (upload.content_type or "").lower().strip()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Content-Type de imagem inválido. Envie PNG, JPG, WEBP ou GIF.",
        )

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid.uuid4().hex}{ext}"
    dest_path = (UPLOAD_DIR / stored_filename).resolve()

    if UPLOAD_DIR not in dest_path.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Caminho de destino inválido.",
        )

    total_bytes = 0
    first_chunk = b""

    try:
        with open(dest_path, "wb") as out_file:
            while True:
                chunk = await upload.read(64 * 1024)
                if not chunk:
                    break
                if not first_chunk:
                    first_chunk = chunk[:32]
                    if not _matches_magic_bytes(first_chunk, ext):
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="O conteúdo do arquivo não corresponde a uma imagem válida.",
                        )
                total_bytes += len(chunk)
                if total_bytes > MAX_IMAGE_SIZE_BYTES:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"Imagem excede o limite máximo de {MAX_IMAGE_SIZE_BYTES // (1024 * 1024)} MB.",
                    )
                out_file.write(chunk)
    except HTTPException:
        if dest_path.exists():
            dest_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        if dest_path.exists():
            dest_path.unlink(missing_ok=True)
        logger.exception("Erro ao salvar imagem enviada (arquivo=%s): %s", safe_original_name, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erro interno ao processar upload da imagem.",
        ) from exc

    if total_bytes == 0:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="O arquivo enviado está vazio.",
        )

    logger.info("Imagem salva com sucesso (stored=%s, bytes=%s).", stored_filename, total_bytes)
    return stored_filename, safe_original_name, content_type, total_bytes


def resolve_image_path(stored_filename: str) -> Path:
    """Resolve caminho seguro dentro de UPLOAD_DIR, bloqueando path traversal."""
    clean_name = os.path.basename(stored_filename)
    if clean_name != stored_filename or ".." in stored_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nome de arquivo inválido.",
        )
    candidate = (UPLOAD_DIR / clean_name).resolve()
    if UPLOAD_DIR not in candidate.parents or not candidate.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Imagem não encontrada.",
        )
    return candidate


def delete_stored_image(stored_filename: str) -> None:
    try:
        clean_name = os.path.basename(stored_filename)
        candidate = (UPLOAD_DIR / clean_name).resolve()
        if UPLOAD_DIR in candidate.parents and candidate.exists():
            candidate.unlink(missing_ok=True)
    except Exception as exc:
        logger.warning("Não foi possível remover arquivo físico %s: %s", stored_filename, exc)
