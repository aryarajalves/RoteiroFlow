from datetime import date, datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ScriptImageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    original_name: str
    content_type: str
    size_bytes: int
    url: str
    created_at: datetime


class ScriptVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    version_number: int
    author_role: str
    title: str
    body: str
    summary: str
    created_at: datetime


class DiffSegment(BaseModel):
    kind: Literal["equal", "added", "removed"]
    text: str


class ScriptCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=50000)
    is_urgent: bool = False
    publish_date: Optional[date] = None

    @field_validator("title", "body")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Campo obrigatório não pode ficar em branco.")
        return cleaned


class ScriptUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    body: Optional[str] = Field(None, min_length=1, max_length=50000)
    is_urgent: Optional[bool] = None
    publish_date: Optional[date] = None
    resend_to_expert: bool = False

    @field_validator("title", "body")
    @classmethod
    def strip_optional(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Campo não pode ficar em branco.")
        return cleaned


class ScriptExpertEditRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=50000)
    feedback_note: Optional[str] = Field(None, max_length=2000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("O texto do roteiro não pode ficar em branco.")
        return cleaned

    @field_validator("title", "feedback_note")
    @classmethod
    def strip_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ScriptNoteRequest(BaseModel):
    feedback_note: Optional[str] = Field(None, max_length=2000)

    @field_validator("feedback_note")
    @classmethod
    def strip_note(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ScriptStatusChangeRequest(BaseModel):
    status: Literal[
        "pending_approval",
        "expert_edited",
        "changes_requested",
        "approved",
        "published",
        "rejected",
    ]
    feedback_note: Optional[str] = Field(None, max_length=2000)

    @field_validator("feedback_note")
    @classmethod
    def strip_note(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class BulkDeleteRequest(BaseModel):
    ids: List[int] = Field(..., min_length=1, max_length=100)


class ScriptListItem(BaseModel):
    id: int
    title: str
    body_preview: str
    status: str
    is_urgent: bool
    publish_date: Optional[date]
    has_edits: bool
    images_count: int
    first_image_url: Optional[str]
    last_edited_by: str
    feedback_note: Optional[str]
    created_at: datetime
    updated_at: datetime
    approved_at: Optional[datetime]
    published_at: Optional[datetime] = None


class ScriptDetailResponse(BaseModel):
    id: int
    title: str
    body: str
    original_body: str
    status: str
    is_urgent: bool
    publish_date: Optional[date]
    has_edits: bool
    last_edited_by: str
    feedback_note: Optional[str]
    created_at: datetime
    updated_at: datetime
    approved_at: Optional[datetime]
    published_at: Optional[datetime] = None
    images: List[ScriptImageResponse]
    versions: List[ScriptVersionResponse]
    diff_segments: List[DiffSegment]
    diff_summary: dict


class PaginatedScriptsResponse(BaseModel):
    items: List[ScriptListItem]
    total: int
    page: int
    limit: int
    total_pages: int
    counts_by_status: dict


class WebhookSettingUpdate(BaseModel):
    name: str = Field("OpenBot", min_length=1, max_length=100)
    webhook_url: str = Field("", max_length=500)
    secret_token: Optional[str] = Field(None, max_length=255)
    clear_secret: bool = False
    is_enabled: bool = True
    enabled_events: Optional[List[str]] = None

    @field_validator("name", "webhook_url")
    @classmethod
    def strip_fields(cls, value: str) -> str:
        return value.strip()


class WebhookSettingResponse(BaseModel):
    id: int
    name: str
    webhook_url: str
    has_secret: bool
    secret_preview: str
    is_enabled: bool
    enabled_events: List[str]
    available_events: List[dict]
    updated_at: datetime


class WebhookLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    script_id: Optional[int]
    event_type: str
    target_url: str
    request_payload: str
    response_status: Optional[int]
    response_body: Optional[str]
    success: bool
    error_message: Optional[str]
    created_at: datetime


class PaginatedWebhookLogsResponse(BaseModel):
    items: List[WebhookLogResponse]
    total: int
    page: int
    limit: int
    total_pages: int


class WebhookTestResponse(BaseModel):
    success: bool
    status_code: Optional[int]
    message: str
    log: WebhookLogResponse
