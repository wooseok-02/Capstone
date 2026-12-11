# 관계 유형 및 분석 결과 모델 정의
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field


class RelationshipType(str, Enum):
    CONFLICT = "conflict"
    SIMILAR = "similar"
    DUPLICATE = "duplicate"
    UNRELATED = "unrelated"


class RelationAnalysisResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relationship_type: RelationshipType = Field(
        description="두 기록 사이의 의미적 관계 유형"
    )

    reason: str = Field(
        description="제공된 두 청크에 근거한 관계 판단 이유"
    )