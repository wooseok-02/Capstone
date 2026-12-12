from types import SimpleNamespace
from uuid import UUID

import pytest

from schema.relation import (
    NotificationContent,
    RelationAnalysisResult,
    RelationshipType,
)
from service.notification import (
    build_notification,
    validate_excerpt,
)


SOURCE_TEXT = (
    "물리계층은 실제 매체를 통한 비트 전송을 담당한다."
)

RELATED_TEXT = (
    "물리계층은 물리적인 매체를 통해 비트를 전송한다."
)

DOCUMENT_VERSION_ID = UUID(
    "bb7686c6-0e00-4b32-b488-dabd4155ec09"
)


@pytest.fixture
def candidate():
    return SimpleNamespace(
        source=SimpleNamespace(
            chunk_text=SOURCE_TEXT,
        ),
        related=SimpleNamespace(
            chunk_text=RELATED_TEXT,
            document_version_id=DOCUMENT_VERSION_ID,
        ),
    )


@pytest.fixture
def analysis():
    return RelationAnalysisResult(
        relationship_type=RelationshipType.DUPLICATE,
        reason="두 기록이 동일한 내용을 설명합니다.",
        notification_content=NotificationContent(
            title="기존 기록을 발견했어요",
            bubble_message="물리계층에 관한 기록이 있어요!",
            source_excerpt=SOURCE_TEXT,
            related_excerpt=RELATED_TEXT,
        ),
    )


def test_valid_excerpt():
    assert validate_excerpt(
        "비트 전송",
        SOURCE_TEXT,
    ) == "비트 전송"


def test_invalid_excerpt():
    assert validate_excerpt(
        "존재하지 않는 문장",
        SOURCE_TEXT,
    ) == SOURCE_TEXT


def test_empty_excerpt():
    assert validate_excerpt(
        " ",
        SOURCE_TEXT,
    ) == SOURCE_TEXT


@pytest.mark.parametrize(
    "relationship_type",
    [
        RelationshipType.CONFLICT,
        RelationshipType.SIMILAR,
        RelationshipType.DUPLICATE,
    ],
)
def test_related_notification(
    candidate,
    analysis,
    relationship_type,
):
    analysis.relationship_type = relationship_type

    result = build_notification(candidate, analysis)

    assert result is not None
    assert len(result["related_documents"]) == 1

    related = result["related_documents"][0]

    assert related["relationship_type"] == (
        relationship_type.value
    )

    assert related["related_document_version_id"] == (
        DOCUMENT_VERSION_ID
    )

    assert related["connection_reason"] == analysis.reason


def test_unrelated(candidate):
    analysis = RelationAnalysisResult(
        relationship_type=RelationshipType.UNRELATED,
        reason="서로 다른 주제입니다.",
        notification_content=None,
    )

    assert build_notification(
        candidate,
        analysis,
    ) is None


def test_no_candidate(analysis):
    assert build_notification(None, analysis) is None


def test_analysis_failed(candidate):
    assert build_notification(candidate, None) is None


def test_excerpt_fallback(candidate, analysis):
    analysis.notification_content.source_excerpt = (
        "원문에 없는 내용"
    )

    result = build_notification(candidate, analysis)

    related = result["related_documents"][0]

    assert related["source_excerpt"] == SOURCE_TEXT
    assert related["related_excerpt"] == RELATED_TEXT


def test_missing_content(candidate):
    analysis = RelationAnalysisResult(
        relationship_type=RelationshipType.DUPLICATE,
        reason="동일한 정보입니다.",
        notification_content=None,
    )

    assert build_notification(
        candidate,
        analysis,
    ) is None