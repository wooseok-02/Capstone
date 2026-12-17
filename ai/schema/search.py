from uuid import UUID

from pydantic import Field, BaseModel, field_validator


class FolderScope(BaseModel):
    folder_id: UUID = Field(...)
    directory : str | None = None

    @field_validator('directory')
    @classmethod
    def validate_directory(cls, v):
        if v is  None :
            return v

        parts= v.split('/')

        if (
            not v.strip()
            or "\\" in v
            or ":" in v
            or any(part in ("", ".", "..") for part in parts)
        ):
            raise ValueError("Invalid relative directory")

        return v



class SearchRequest(BaseModel):
    query : str = Field(min_length=1, max_length=2000)
    user_id : int = Field(gt=0)
    scope : FolderScope | None = None

    @field_validator('query',mode='before')
    @classmethod
    def normalize_query(cls, v):
        return v.strip() if isinstance(v,str) else v



class SearchCandidate(BaseModel):
    document_id : UUID
    version : int
    evidence_text : str
    similarity : float

class CandidateJudgment(BaseModel):
    candidate_id: int
    is_relevant: bool
    recommendation_reason: str | None


class SearchAnalysisResult(BaseModel):
    judgments: list[CandidateJudgment]


class SearchHit(BaseModel):
    document_id: UUID
    version: int = Field(ge=1)
    evidence_text: str = Field(min_length=1)
    recommendation_reason: str = Field(min_length=1)


class SearchResponse(BaseModel):
    results: list[SearchHit] = Field(max_length=5)
