from enum import Enum

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base, now_local


class ScriptStatus(str, Enum):
    pending_approval = "pending_approval"
    expert_edited = "expert_edited"
    changes_requested = "changes_requested"
    approved = "approved"
    published = "published"
    rejected = "rejected"


class Script(Base):
    __tablename__ = "scripts"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    original_body = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default=ScriptStatus.pending_approval.value, index=True)
    is_urgent = Column(Boolean, nullable=False, default=False, index=True)
    publish_date = Column(Date, nullable=True, index=True)
    feedback_note = Column(Text, nullable=True)
    last_edited_by = Column(String(30), nullable=False, default="creator")
    created_at = Column(DateTime, nullable=False, default=now_local, index=True)
    updated_at = Column(DateTime, nullable=False, default=now_local, onupdate=now_local)
    approved_at = Column(DateTime, nullable=True)
    published_at = Column(DateTime, nullable=True)

    images = relationship(
        "ScriptImage",
        back_populates="script",
        cascade="all, delete-orphan",
        order_by="ScriptImage.created_at.asc(), ScriptImage.id.asc()",
    )
    versions = relationship(
        "ScriptVersion",
        back_populates="script",
        cascade="all, delete-orphan",
        order_by="ScriptVersion.version_number.desc(), ScriptVersion.id.desc()",
    )
    webhook_logs = relationship(
        "WebhookLog",
        back_populates="script",
        cascade="all, delete-orphan",
        order_by="WebhookLog.created_at.desc(), WebhookLog.id.desc()",
    )

    __table_args__ = (
        Index("ix_scripts_urgent_publish", "is_urgent", "publish_date", "id"),
    )


class ScriptImage(Base):
    __tablename__ = "script_images"

    id = Column(Integer, primary_key=True, index=True)
    script_id = Column(Integer, ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False, index=True)
    stored_filename = Column(String(120), nullable=False, unique=True)
    original_name = Column(String(255), nullable=False)
    content_type = Column(String(80), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    created_at = Column(DateTime, nullable=False, default=now_local)

    script = relationship("Script", back_populates="images")


class ScriptVersion(Base):
    __tablename__ = "script_versions"

    id = Column(Integer, primary_key=True, index=True)
    script_id = Column(Integer, ForeignKey("scripts.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number = Column(Integer, nullable=False)
    author_role = Column(String(30), nullable=False)
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    summary = Column(String(255), nullable=False, default="")
    created_at = Column(DateTime, nullable=False, default=now_local)

    script = relationship("Script", back_populates="versions")

    __table_args__ = (
        Index("ix_script_versions_script_num", "script_id", "version_number"),
    )


class WebhookSetting(Base):
    __tablename__ = "webhook_settings"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, default="OpenBot")
    webhook_url = Column(String(500), nullable=False, default="")
    secret_token = Column(String(255), nullable=False, default="")
    enabled_events = Column(Text, nullable=False, default='["script.approved", "script.published"]')
    is_enabled = Column(Boolean, nullable=False, default=True)
    updated_at = Column(DateTime, nullable=False, default=now_local, onupdate=now_local)


class WebhookLog(Base):
    __tablename__ = "webhook_logs"

    id = Column(Integer, primary_key=True, index=True)
    script_id = Column(Integer, ForeignKey("scripts.id", ondelete="SET NULL"), nullable=True, index=True)
    event_type = Column(String(60), nullable=False)
    target_url = Column(String(500), nullable=False)
    request_payload = Column(Text, nullable=False)
    response_status = Column(Integer, nullable=True)
    response_body = Column(Text, nullable=True)
    success = Column(Boolean, nullable=False, default=False, index=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=now_local, index=True)

    script = relationship("Script", back_populates="webhook_logs")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(200), nullable=False, unique=True, index=True)
    whatsapp = Column(String(30), nullable=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="super_admin")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=now_local)
    updated_at = Column(DateTime, nullable=False, default=now_local, onupdate=now_local)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), nullable=False, unique=True, index=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=now_local)


class McpToken(Base):
    __tablename__ = "mcp_tokens"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    token_prefix = Column(String(24), nullable=False)
    token_hash = Column(String(64), nullable=False, unique=True, index=True)
    scopes = Column(Text, nullable=False, default='["scripts:read"]')
    expires_at = Column(DateTime, nullable=True)
    last_used_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=now_local)
