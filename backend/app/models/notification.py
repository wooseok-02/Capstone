from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, StringConstraints


NonBlankText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class RelationshipType(StrEnum):
    CONFLICT = "conflict"
    SIMILAR = "similar"
    DUPLICATE = "duplicate"


class RelatedDocumentResult(BaseModel):
    """저장 서비스에서 사용하는 관련 문서 한 건."""

    related_document_version_id: UUID
    relationship_type: RelationshipType
    connection_reason: NonBlankText
    source_excerpt: NonBlankText
    related_excerpt: NonBlankText


class NotificationCreate(BaseModel):
    """AI 응답 또는 테스트 데이터를 변환해서 전달하는 내부 입력."""

    source_document_version_id: UUID
    source_device_id: UUID | None = None
    title: NonBlankText
    bubble_message: NonBlankText
    related_documents: tuple[RelatedDocumentResult, ...]
