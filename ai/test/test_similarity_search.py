from contextlib import nullcontext
from uuid import UUID

from service import similarity_search


def test_search_returns_empty_result_for_owned_version(monkeypatch):
    version_id = UUID(int=1)
    document_id = UUID(int=2)
    connection = object()

    monkeypatch.setattr(
        similarity_search, "get_connection", lambda: nullcontext(connection),
    )

    def load_source(conn, *, user_id, document_version_id):
        assert (conn, user_id, document_version_id) == (connection, 7, version_id)
        return document_id

    def find_candidates(conn, **kwargs):
        assert conn is connection
        assert kwargs == {
            "user_id": 7,
            "document_version_id": version_id,
            "source_document_id": document_id,
        }
        return []

    monkeypatch.setattr(similarity_search, "load_search_source", load_source)
    monkeypatch.setattr(similarity_search, "search_candidate_pairs", find_candidates)

    result = similarity_search.search_document_candidates(
        user_id=7, document_version_id=version_id,
    )

    assert result.document_version_id == version_id
    assert result.candidates == []

