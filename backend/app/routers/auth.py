import hashlib
import logging
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.config import SESSION_COOKIE_NAME, SESSION_EXPIRE_HOURS
from app.database import get_db, now_local
from app.models import PasswordResetToken, User
from app.services.auth_service import (
    create_access_token,
    get_current_user,
    hash_password,
    needs_rehash,
    verify_password,
)

logger = logging.getLogger("roteiroflow.auth.router")

router = APIRouter(prefix="/api/auth", tags=["Autenticação"])


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=200)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned:
            raise ValueError("Informe um e-mail válido.")
        return cleaned


class UserPublicResponse(BaseModel):
    id: int
    name: str
    email: str
    role: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublicResponse


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email, User.is_active.is_(True)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        logger.warning("Tentativa de login falhou para e-mail=%s.", payload.email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-mail ou senha inválidos.",
        )

    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        db.commit()
        logger.info("Hash de senha atualizado automaticamente para Argon2id (user_id=%s).", user.id)

    token = create_access_token(user)
    cookie_max_age = (
        SESSION_EXPIRE_HOURS * 3600
        if SESSION_EXPIRE_HOURS > 0
        else 10 * 365 * 24 * 3600  # 10 anos quando SESSION_EXPIRE_HOURS=0 (indefinido)
    )
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=cookie_max_age,
        path="/",
    )
    logger.info("Login realizado com sucesso (user_id=%s, role=%s).", user.id, user.role)
    return LoginResponse(
        access_token=token,
        user=UserPublicResponse(id=user.id, name=user.name, email=user.email, role=user.role),
    )


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"detail": "Sessão encerrada com sucesso."}


@router.get("/me", response_model=UserPublicResponse)
def me(current_user: User = Depends(get_current_user)):
    return UserPublicResponse(
        id=current_user.id,
        name=current_user.name,
        email=current_user.email,
        role=current_user.role,
    )


def _validate_strong_password(password: str) -> str:
    if len(password) < 12:
        raise ValueError("A senha deve ter pelo menos 12 caracteres.")
    if not re.search(r"[A-Z]", password):
        raise ValueError("A senha deve conter pelo menos uma letra maiúscula.")
    if not re.search(r"[a-z]", password):
        raise ValueError("A senha deve conter pelo menos uma letra minúscula.")
    if not re.search(r"\d", password):
        raise ValueError("A senha deve conter pelo menos um número.")
    if not re.search(r"[^A-Za-z0-9]", password):
        raise ValueError("A senha deve conter pelo menos um caractere especial.")
    return password


class ResetPasswordConfirmRequest(BaseModel):
    token: str = Field(..., min_length=10, max_length=255)
    password: str = Field(..., min_length=12, max_length=200)
    confirm_password: str = Field(..., min_length=12, max_length=200)

    @field_validator("password")
    @classmethod
    def check_strength(cls, value: str) -> str:
        return _validate_strong_password(value)


def _get_valid_reset_record(db: Session, raw_token: str) -> PasswordResetToken:
    token_hash = hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash)
        .first()
    )
    if not record or record.used_at is not None or record.expires_at < now_local():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Link inválido, já utilizado ou expirado. Solicite um novo link ao administrador.",
        )
    return record


@router.get("/reset-password/validate")
def validate_reset_password_token(token: str = Query(..., min_length=10, max_length=255), db: Session = Depends(get_db)):
    record = _get_valid_reset_record(db, token)
    user = db.query(User).filter(User.id == record.user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Usuário vinculado ao link não encontrado ou inativo.",
        )
    return {
        "valid": True,
        "name": user.name,
        "email": user.email,
        "expires_at": record.expires_at.isoformat(),
    }


@router.post("/reset-password/confirm")
def confirm_reset_password(payload: ResetPasswordConfirmRequest, db: Session = Depends(get_db)):
    if payload.password != payload.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="As duas senhas digitadas não coincidem.",
        )

    record = _get_valid_reset_record(db, payload.token)
    user = db.query(User).filter(User.id == record.user_id, User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Usuário vinculado ao link não encontrado ou inativo.",
        )

    now = now_local()
    user.password_hash = hash_password(payload.password)  # Argon2id obrigatório
    user.updated_at = now
    record.used_at = now
    db.commit()
    logger.info("Senha alterada pelo usuário via link de uso único (user_id=%s).", user.id)
    return {"detail": "Senha alterada com sucesso! Agora você já pode entrar no painel."}
