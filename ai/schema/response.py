from typing import Literal

from pydantic import BaseModel, ConfigDict, NonNegativeInt, PositiveInt, Field


class EmbeddingChunk(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    chunk_index: NonNegativeInt
    chunk_text: str
    page_number: int | None
    embedding: list[float]


class EmbeddingSuccessResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_version_id: str
    status: Literal["success"] = "success"
    embedding_model: str
    embedding_dim: PositiveInt
    chunks: list[EmbeddingChunk]


class EmbeddingFailedResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_version_id: str
    status: Literal["failed"] = "failed"


EmbeddingResponse = EmbeddingSuccessResponse | EmbeddingFailedResponse
from uuid import UUID  # 파일 상단에 추가


class RelatedDocument(BaseModel):
    related_document_version_id: UUID
    relationship_type: Literal["conflict", "similar", "duplicate"]
    connection_reason: str
    source_excerpt: str
    related_excerpt: str


class Notification(BaseModel):
    title: str
    bubble_message: str
    related_documents: list[RelatedDocument] = Field(max_length=1)


class UploadSuccessResponse(BaseModel):
    status: Literal["success"] = "success"
    document_version_id: UUID
    chunk_count: NonNegativeInt
    notification: Notification | None = None


class UploadFailedResponse(BaseModel):
    status: Literal["failed"] = "failed"
    document_version_id: UUID
    error_code: Literal["DOCUMENT_PROCESSING_FAILED", "DB_SAVE_FAILED"]
    message: str
    notification: None = None
