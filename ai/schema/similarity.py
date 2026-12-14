from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, NonNegativeInt


class SourceChunk(BaseModel):
    chunk_index: NonNegativeInt
    chunk_text: str
    page_numbers: list[int] | None = None


class RelatedChunk(SourceChunk):
    document_id: UUID
    document_version_id: UUID


class CandidatePair(BaseModel):
    rank: Literal[1, 2, 3]
    similarity_score: float = Field(ge=-1, le=1)
    source: SourceChunk
    related: RelatedChunk

    @classmethod
    def from_row(cls, row: dict, *, rank: int) -> "CandidatePair":
        return cls(
            rank=rank,
            similarity_score=row["similarity_score"],
            source=SourceChunk(
                chunk_index=row["source_chunk_index"],
                chunk_text=row["source_chunk_text"],
                page_numbers=row["source_page_numbers"],
            ),
            related=RelatedChunk(
                document_id=row["related_document_id"],
                document_version_id=row["related_document_version_id"],
                chunk_index=row["related_chunk_index"],
                chunk_text=row["related_chunk_text"],
                page_numbers=row["related_page_numbers"],
            ),
        )


class SearchResult(BaseModel):
    document_version_id: UUID
    candidates: list[CandidatePair] = Field(max_length=3)
    candidate_query_ms: float = Field(ge=0)
    total_ms: float = Field(ge=0)