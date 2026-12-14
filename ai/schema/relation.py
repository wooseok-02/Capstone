# 관계 유형 및 분석 결과 모델 정의
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field


class RelationshipType(str, Enum):
    CONFLICT = "conflict"
    SIMILAR = "similar"
    DUPLICATE = "duplicate"
    UNRELATED = "unrelated"


class NotificationContent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(
        description=(
            "두 기록이 실제로 연결되는 구체적인 핵심 주제. "
            "사용자가 기록의 내용을 떠올릴 수 있는 간결한 제목"
        )
    )

    bubble_message: str = Field(
        description=(
            "title의 문구를 그대로 포함하며 "
            "관련 기록의 발견 사실과 관계의 특징을 "
            "친근하게 전달하는 한 문장"
        )
    )

    source_excerpt: str = Field(
        description="새로운 기록에서 그대로 발췌한 원문"
    )

    related_excerpt: str = Field(
        description="과거 기록에서 그대로 발췌한 원문"
    )


class RelationAnalysisResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relationship_type: RelationshipType = Field(
        description="두 기록 사이의 의미적 관계 유형"
    )

    reason: str = Field(
        description="사용자가 이해할 수 있는 관계 판단 이유"
    )

    notification_content: NotificationContent | None = Field(
        description=(
            "충돌, 유사, 반복인 경우 알림 콘텐츠를 생성하고 "
            "무관한 경우 null을 반환"
        )
    )