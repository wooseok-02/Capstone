# 관계 분석 로직 단위 테스트
from unittest.mock import Mock

import pytest
from langchain_core.exceptions import OutputParserException

from schema.relation import (
    RelationshipType,
    RelationAnalysisResult,
)
from service.relation_analysis import analyze_relation


@pytest.fixture
def candidate():
    return Mock(
        source=Mock(
            chunk_text="물리계층은 비트 전송을 담당한다."
        ),
        related=Mock(
            chunk_text="물리계층은 물리적 매체로 비트를 전송한다."
        ),
    )


@pytest.fixture
def mock_model(monkeypatch):
    model = Mock()

    monkeypatch.setattr(
        "service.relation_analysis.get_relation_model",
        lambda: model,
    )

    monkeypatch.setattr(
        "service.relation_analysis.time.sleep",
        lambda _: None,
    )

    monkeypatch.setenv("LLM_MAX_ATTEMPTS", "3")

    return model


def test_success(candidate, mock_model):
    mock_model.invoke.return_value = RelationAnalysisResult(
        relationship_type=RelationshipType.DUPLICATE,
        reason="두 기록이 동일한 정보를 설명합니다.",
    )

    result = analyze_relation(candidate)

    assert result.relationship_type == RelationshipType.DUPLICATE
    assert mock_model.invoke.call_count == 1


def test_unrelated(candidate, mock_model):
    mock_model.invoke.return_value = RelationAnalysisResult(
        relationship_type=RelationshipType.UNRELATED,
        reason="의미적으로 관련된 내용이 없습니다.",
    )

    result = analyze_relation(candidate)

    assert result.relationship_type == RelationshipType.UNRELATED


def test_retry_success(candidate, mock_model):
    mock_model.invoke.side_effect = [
        OutputParserException("Temporary parsing error"),
        RelationAnalysisResult(
            relationship_type=RelationshipType.DUPLICATE,
            reason="동일한 내용입니다.",
        ),
    ]

    result = analyze_relation(candidate)

    assert result.relationship_type == RelationshipType.DUPLICATE
    assert mock_model.invoke.call_count == 2


def test_all_attempts_failed(candidate, mock_model):
    mock_model.invoke.side_effect = OutputParserException(
        "Invalid response"
    )

    result = analyze_relation(candidate)

    assert result is None
    assert mock_model.invoke.call_count == 3


def test_non_retryable_error(candidate, mock_model):
    mock_model.invoke.side_effect = RuntimeError(
        "Non-retryable error"
    )

    result = analyze_relation(candidate)

    assert result is None
    assert mock_model.invoke.call_count == 1


def test_invalid_output(candidate, mock_model):
    mock_model.invoke.return_value = "invalid output"

    result = analyze_relation(candidate)

    assert result is None
    assert mock_model.invoke.call_count == 3


def test_empty_reason(candidate, mock_model):
    mock_model.invoke.return_value = RelationAnalysisResult(
        relationship_type=RelationshipType.SIMILAR,
        reason=" ",
    )

    result = analyze_relation(candidate)

    assert result is None
    assert mock_model.invoke.call_count == 3