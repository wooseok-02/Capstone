
from math import isfinite

from pydantic import BaseModel, Field, field_validator


EMBEDDING_MODEL = (
    "sentence-transformers/paraphrase-MiniLM-L3-v2"
)

EMBEDDING_DIM = 384


class ChunkRecord(BaseModel):
    chunk_text: str = Field(min_length=1)
    embedding: list[float]
    page_numbers: list[int] | None = None

    @field_validator("chunk_text")
    @classmethod
    def validate_text(cls, value):
        if not value.strip():
            raise ValueError("Chunk text is empty")

        return value

    @field_validator("embedding")
    @classmethod
    def validate_embedding(cls, value):
        if len(value) != EMBEDDING_DIM:
            raise ValueError(
                f"Embedding must have "
                f"{EMBEDDING_DIM} dimensions"
            )

        if not all(isfinite(v) for v in value):
            raise ValueError(
                "Embedding contains invalid values"
            )

        return value

    @field_validator("page_numbers")
    @classmethod
    def validate_pages(cls, value):
        if not value:
            return None

        if any(page < 1 for page in value):
            raise ValueError(
                "Page numbers must be positive"
            )

        return sorted(set(value))


class ChunkSaveResult(BaseModel):
    chunk_count: int
    reused: bool
