from uuid import uuid4
from unittest.mock import Mock


from schema.search import (
    SearchRequest,
    SearchCandidate,
    SearchAnalysisResult,
    CandidateJudgment,
)
from service import record_search
from repository.record_search_repository import validate_scope, find_candidates
from service.embedding.embedding import embed_documents
from service.search_analysis import analyze_candidates


def make_candidates(count):
    return [
        SearchCandidate(
            document_id=uuid4(),
            version=1,
            evidence_text=f"테스트 원문 {i}",
            similarity=1.0 - i * 0.001,
        )
        for i in range(count)
    ]


def test_empty_candidates(monkeypatch):
    monkeypatch.setattr(
        record_search,
        "validate_scope",
        Mock(),
    )
    monkeypatch.setattr(
        record_search,
        "embed_documents",
        Mock(return_value=[[0.1] * 384]),
    )
    monkeypatch.setattr(
        record_search,
        "find_candidates",
        Mock(return_value=[]),
    )

    analyze = Mock()

    monkeypatch.setattr(
        record_search,
        "analyze_candidates",
        analyze,
    )

    result = record_search.run_record_search(
        SearchRequest(
            query="임베딩",
            user_id=7,
        )
    )

    assert result.results == []
    analyze.assert_not_called()


def test_single_llm_call_and_result_limit(
    monkeypatch,
):
    candidates = make_candidates(10)

    monkeypatch.setattr(
        record_search,
        "validate_scope",
        Mock(),
    )
    monkeypatch.setattr(
        record_search,
        "embed_documents",
        Mock(return_value=[[0.1] * 384]),
    )

    search = Mock(return_value=candidates)

    monkeypatch.setattr(
        record_search,
        "find_candidates",
        search,
    )

    analysis = SearchAnalysisResult(
        judgments=[
            CandidateJudgment(
                candidate_id=i,
                is_relevant=i != 2,
                recommendation_reason=(
                    None if i == 2 else "관련된 기록입니다."
                ),
            )
            for i in range(1, 11)
        ]
    )

    analyze = Mock(return_value=analysis)

    monkeypatch.setattr(
        record_search,
        "analyze_candidates",
        analyze,
    )

    result = record_search.run_record_search(
        SearchRequest(
            query="임베딩",
            user_id=7,
        )
    )

    analyze.assert_called_once()

    assert search.call_args.kwargs["limit"] == 10
    assert len(result.results) == 5

    assert candidates[1].document_id not in [
        hit.document_id for hit in result.results
    ]

    assert result.results[0].evidence_text == (
        candidates[0].evidence_text
    )