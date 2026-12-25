import hashlib
import logging
import math
import re
import secrets
from datetime import datetime, timedelta
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import case, desc, or_
from sqlalchemy.orm import Session

from app.database import get_db, now_local
from app.models import PasswordResetToken, User
from app.services.auth_service import get_current_user, hash_password

logger = logging.getLogger("roteiroflow.users")

router = APIRouter(prefix="/api/users", tags=["Gestão de Usuários"])

# Únicos cargos permitidos para criação manual
CreatableRole = Literal["admin", "user"]


def validate_strong_password(password: str) -> str:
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


def _require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role not in {"super_admin", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Apenas administradores podem gerenciar usuários.",
        )
    return current_user


class UserListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    whatsapp: Optional[str]
    role: str
    is_active: bool
    created_at: datetime


class PaginatedUsersResponse(BaseModel):
    items: List[UserListItem]
    total: int
    page: int
    limit: int
    total_pages: int


class UserCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=3, max_length=200)
    whatsapp: Optional[str] = Field(None, max_length=30)
    password: str = Field(..., min_length=12, max_length=200)
    role: CreatableRole = "user"

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Informe o nome completo do usuário.")
        return cleaned

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Informe um e-mail válido.")
        return cleaned

    @field_validator("whatsapp")
    @classmethod
    def clean_whatsapp(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_strong_password(value)


class UserUpdateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=3, max_length=200)
    whatsapp: Optional[str] = Field(None, max_length=30)
    role: CreatableRole = "user"
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Informe o nome completo do usuário.")
        return cleaned

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Informe um e-mail válido.")
        return cleaned

    @field_validator("whatsapp")
    @classmethod
    def clean_whatsapp(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UserResetPasswordRequest(BaseModel):
    password: str = Field(..., min_length=12, max_length=200)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, value: str) -> str:
        return validate_strong_password(value)


@router.get("", response_model=PaginatedUsersResponse)
def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: Optional[str] = Query(None, max_length=120),
    role: Optional[str] = Query(None, max_length=30),
    _admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(User)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.name.ilike(pattern),
                User.email.ilike(pattern),
                User.whatsapp.ilike(pattern),
            )
        )

    if role and role != "all":
        query = query.filter(User.role == role)

    total = query.count()
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1

    # Super Admin sempre aparece em primeiro lugar na listagem
    role_priority = case((User.role == "super_admin", 0), else_=1)
    items = (
        query.order_by(role_priority, desc(User.created_at), desc(User.id))
        .offset((page - 1) * limit)
        .limit(limit)
        .all()
    )
    return PaginatedUsersResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
    )


@router.post("", response_model=UserListItem, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe um usuário cadastrado com este e-mail.",
        )

    now = now_local()
    user = User(
        name=payload.name,
        email=payload.email,
        whatsapp=payload.whatsapp,
        password_hash=hash_password(payload.password),  # Argon2id obrigatório
        role=payload.role,
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("Novo usuário criado (id=%s, email=%s, role=%s, por=%s).", user.id, user.email, user.role, admin.email)
    return user


@router.put("/{user_id}", response_model=UserListItem)
def update_user(
    user_id: int,
    payload: UserUpdateRequest,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )
    if target.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="O Super Admin não pode ser editado.",
        )

    existing = (
        db.query(User)
        .filter(User.email == payload.email, User.id != user_id)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Já existe outro usuário cadastrado com este e-mail.",
        )

    target.name = payload.name
    target.email = payload.email
    target.whatsapp = payload.whatsapp
    target.role = payload.role
    target.is_active = payload.is_active
    target.updated_at = now_local()
    db.commit()
    db.refresh(target)
    logger.info("Usuário atualizado (id=%s, role=%s, active=%s, por=%s).", target.id, target.role, target.is_active, admin.email)
    return target


@router.post("/{user_id}/reset-password")
def reset_user_password(
    user_id: int,
    payload: UserResetPasswordRequest,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )
    if target.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A senha do Super Admin só pode ser alterada no .env do servidor.",
        )

    target.password_hash = hash_password(payload.password)  # Argon2id obrigatório
    target.updated_at = now_local()
    db.commit()
    logger.info("Senha redefinida com Argon2id (user_id=%s, por=%s).", target.id, admin.email)
    return {"detail": "Senha redefinida com sucesso."}


class ResetLinkResponse(BaseModel):
    reset_path: str
    expires_at: datetime


@router.post("/{user_id}/reset-password-link", response_model=ResetLinkResponse)
def generate_reset_password_link(
    user_id: int,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )
    if target.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A senha do Super Admin só pode ser alterada no .env do servidor.",
        )

    now = now_local()
    # Invalida links anteriores ainda não utilizados deste usuário
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == target.id,
        PasswordResetToken.used_at.is_(None),
    ).update({"used_at": now})

    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    expires_at = now + timedelta(hours=24)

    record = PasswordResetToken(
        user_id=target.id,
        token_hash=token_hash,
        expires_at=expires_at,
        created_at=now,
    )
    db.add(record)
    db.commit()

    logger.info("Link de redefinição de senha gerado (user_id=%s, por=%s).", target.id, admin.email)
    return ResetLinkResponse(
        reset_path=f"/redefinir-senha?token={raw_token}",
        expires_at=expires_at,
    )


@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não pode excluir o próprio usuário logado.",
        )
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuário não encontrado.",
        )
    if target.role == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="O Super Admin não pode ser excluído nem editado.",
        )
    db.delete(target)
    db.commit()
    logger.info("Usuário excluído (id=%s, por=%s).", user_id, admin.email)
    return {"detail": "Usuário excluído com sucesso."}
