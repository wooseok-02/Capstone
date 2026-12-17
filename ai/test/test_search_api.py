from unittest.mock import Mock

from fastapi.testclient import TestClient

from api.upload import app
from api import search
from schema.search import SearchResponse
from repository.record_search_repository import (
    ScopeNotFoundError,
)


client = TestClient(app)


def test_empty_query():
    response = client.post(
        "/search",
        json={
            "query": "   ",
            "user_id": 7,
        },
    )

    assert response.status_code == 422


def test_empty_result(monkeypatch):
    monkeypatch.setattr(
        search,
        "run_record_search",
        Mock(
            return_value=SearchResponse(
                results=[]
            )
        ),
    )

    response = client.post(
        "/search",
        json={
            "query": "임베딩",
            "user_id": 7,
        },
    )

    assert response.status_code == 200
    assert response.json() == {"results": []}


def test_scope_not_found(monkeypatch):
    monkeypatch.setattr(
        search,
        "run_record_search",
        Mock(side_effect=ScopeNotFoundError()),
    )

    response = client.post(
        "/search",
        json={
            "query": "임베딩",
            "user_id": 7,
            "scope": {
                "folder_id":
                    "11111111-1111-4111-8111-111111111111"
            },
        },
    )

    assert response.status_code == 404


def test_search_failure(monkeypatch):
    monkeypatch.setattr(
        search,
        "run_record_search",
        Mock(side_effect=RuntimeError()),
    )

    response = client.post(
        "/search",
        json={
            "query": "임베딩",
            "user_id": 7,
        },
    )

    assert response.status_code == 500