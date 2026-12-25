import base64
import hashlib
import hmac
import json
import logging
import time
from typing import Optional

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.config import (
    JWT_SECRET,
    SESSION_COOKIE_NAME,
    SESSION_EXPIRE_HOURS,
    SUPER_ADMIN_EMAIL,
    SUPER_ADMIN_NAME,
    SUPER_ADMIN_PASSWORD,
)
from app.database import get_db, now_local
from app.models import User

logger = logging.getLogger("roteiroflow.auth")

_password_hasher = PasswordHasher()  # Padrão Argon2id (memory-hard)


def hash_password(password: str) -> str:
    """Gera hash de senha usando Argon2id (proteção contra ataques de GPU)."""
    return _password_hasher.hash(password)


def _verify_legacy_pbkdf2(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt_hex, digest_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def verify_password(password: str, stored_hash: str) -> bool:
    """Verifica senha em Argon2id (com fallback seguro para legado pbkdf2_sha256)."""
    if stored_hash.startswith("$argon2id$"):
        try:
            return _password_hasher.verify(stored_hash, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False
    if stored_hash.startswith("pbkdf2_sha256$"):
        return _verify_legacy_pbkdf2(password, stored_hash)
    return False


def needs_rehash(stored_hash: str) -> bool:
    """Indica se o hash deve ser atualizado para Argon2id com parâmetros atuais."""
    if not stored_hash.startswith("$argon2id$"):
        return True
    try:
        return _password_hasher.check_needs_rehash(stored_hash)
    except Exception:
        return True


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def create_access_token(user: User) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    payload_data = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
    }
    # SESSION_EXPIRE_HOURS <= 0 gera token sem expiração (indefinido)
    if SESSION_EXPIRE_HOURS > 0:
        payload_data["exp"] = int(time.time()) + SESSION_EXPIRE_HOURS * 3600
    payload = _b64url_encode(json.dumps(payload_data).encode("utf-8"))
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(signature)}"


def decode_access_token(token: str) -> Optional[dict]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header, payload, signature = parts
        signing_input = f"{header}.{payload}".encode("ascii")
        expected_sig = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(signature)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        data = json.loads(_b64url_decode(payload).decode("utf-8"))
        if "exp" in data and data["exp"] is not None:
            if int(data["exp"]) < int(time.time()):
                return None
        return data
    except Exception:
        return None


def _extract_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token:
        return cookie_token.strip()
    return None


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = _extract_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autenticação necessária. Faça login para continuar.",
        )

    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessão expirada ou inválida. Faça login novamente.",
        )

    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de sessão inválido.",
        ) from exc

    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário não encontrado ou inativo.",
        )
    return user


def seed_super_admin(db: Session) -> None:
    """Cria ou sincroniza o primeiro usuário Super Admin a partir das variáveis de ambiente."""
    if not SUPER_ADMIN_EMAIL or not SUPER_ADMIN_PASSWORD:
        logger.warning(
            "SUPER_ADMIN_EMAIL ou SUPER_ADMIN_PASSWORD não configurados no .env do backend."
        )
        return

    existing = db.query(User).filter(User.email == SUPER_ADMIN_EMAIL).first()
    now = now_local()
    if existing:
        existing.name = SUPER_ADMIN_NAME
        existing.role = "super_admin"
        existing.is_active = True
        if not verify_password(SUPER_ADMIN_PASSWORD, existing.password_hash) or needs_rehash(
            existing.password_hash
        ):
            existing.password_hash = hash_password(SUPER_ADMIN_PASSWORD)
            existing.updated_at = now
        db.commit()
        logger.info("Super Admin sincronizado (%s).", SUPER_ADMIN_EMAIL)
        return

    user = User(
        name=SUPER_ADMIN_NAME,
        email=SUPER_ADMIN_EMAIL,
        password_hash=hash_password(SUPER_ADMIN_PASSWORD),
        role="super_admin",
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    db.commit()
    logger.info("Super Admin criado com sucesso (%s).", SUPER_ADMIN_EMAIL)
