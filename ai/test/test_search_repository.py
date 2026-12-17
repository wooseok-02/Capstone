import os

import pytest

from repository.record_search_repository import (
    find_candidates,
)
from service.record_search import embed_documents

from langchain_core.documents import Document


def test_real_search_candidates():
    user_id = os.getenv("TEST_SEARCH_USER_ID")
    query = os.getenv("TEST_SEARCH_QUERY")

    if not user_id or not query:
        pytest.skip(
            "Search test data is not configured"
        )

    vector = embed_documents([
        Document(page_content=query)
    ])[0]

    candidates = find_candidates(
        user_id=int(user_id),
        query_vector=vector,
        scope=None,
        threshold=-1.0,
        limit=10,
    )

    assert candidates, (
        "Expected indexed documents for test user"
    )
    assert len(candidates) <= 10

    document_ids = [
        candidate.document_id
        for candidate in candidates
    ]

    assert len(document_ids) == len(
        set(document_ids)
    )

    scores = [
        candidate.similarity
        for candidate in candidates
    ]

    assert scores == sorted(
        scores,
        reverse=True,
    )