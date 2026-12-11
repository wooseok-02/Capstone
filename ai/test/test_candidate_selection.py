from unittest.mock import Mock

import pytest

from schema.similarity import SearchResult, CandidatePair
from service.candidate_selection import (
    select_candidate,
    get_similarity_threshold,
)


def make_result(*scores):
    candidates = [
        Mock(
            spec=CandidatePair,
            rank=index + 1,
            similarity_score=score,
        )
        for index, score in enumerate(scores)
    ]

    return Mock(
        spec=SearchResult,
        candidates=candidates,
    )


@pytest.fixture(autouse=True)
def set_threshold(monkeypatch):
    monkeypatch.setenv(
        "SIMILARITY_THRESHOLD",
        "0.985",
    )


def test_above_threshold():
    result = make_result(0.985035)

    assert select_candidate(result) is result.candidates[0]


def test_below_threshold():
    result = make_result(0.984401)

    assert select_candidate(result) is None


def test_equal_threshold():
    result = make_result(0.985)

    assert select_candidate(result) is result.candidates[0]


def test_empty_candidates():
    result = make_result()

    assert select_candidate(result) is None


def test_select_only_top_candidate():
    result = make_result(
        0.985035,
        0.984401,
        0.982736,
    )

    assert select_candidate(result) is result.candidates[0]


def test_changed_threshold(monkeypatch):
    monkeypatch.setenv(
        "SIMILARITY_THRESHOLD",
        "0.99",
    )

    result = make_result(0.985035)

    assert select_candidate(result) is None


def test_invalid_threshold(monkeypatch):
    monkeypatch.setenv(
        "SIMILARITY_THRESHOLD",
        "1.5",
    )

    with pytest.raises(ValueError):
        get_similarity_threshold()