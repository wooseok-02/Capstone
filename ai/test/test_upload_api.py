from io import BytesIO
from uuid import UUID

from fastapi.testclient import TestClient
from langchain_core.documents import Document

import api.upload as upload
from schema.chunk import EMBEDDING_DIM, ChunkSaveResult
from schema.similarity import SearchResult
from types import SimpleNamespace
from uuid import UUID
import pytest

from schema.relation import (
    NotificationContent,
    RelationAnalysisResult,
    RelationshipType,
)
VERSION_ID = UUID("11111111-1111-4111-8111-111111111111")
REQUEST = {
    "user_id": 7,
    "document_version_id": str(VERSION_ID),
    "file_url": "https://example.com/sample.md",
}

def test_upload_saves_chunks_then_searches(monkeypatch):
    calls = []
    chunks = [
        Document(page_content="first", metadata={"page_number": 2}),
        Document(page_content="second", metadata={"page": 3}),
        Document(page_content="third"),
    ]
    monkeypatch.setattr(
        upload, "urlopen", lambda url, timeout: BytesIO(b"sample content"),
    )
    monkeypatch.setattr(upload, "load_file", lambda file, name: chunks)
    monkeypatch.setattr(upload, "chunk_documents", lambda docs, **kwargs: docs)
    monkeypatch.setattr(
        upload, "embed_documents", lambda docs: [[0.1] * EMBEDDING_DIM for _ in docs],
    )

    def save_chunks(*, user_id, document_version_id, chunks):
        calls.append(("save", user_id, document_version_id))
        assert [chunk.page_numbers for chunk in chunks] == [[2], [3], None]
        return ChunkSaveResult(chunk_count=len(chunks), reused=False)

    def search(*, user_id, document_version_id):
        calls.append(("search", user_id, document_version_id))
        return SearchResult(
            document_version_id=document_version_id,
            candidates=[],
            candidate_query_ms=0,
            total_ms=0,
        )

    monkeypatch.setattr(upload, "save_chunks", save_chunks)
    monkeypatch.setattr(upload, "search_document_candidates", search)
    response = TestClient(upload.app).post("/upload", json=REQUEST)

    assert response.status_code == 200
    assert response.json() == {
        "status": "success",
        "document_version_id": str(VERSION_ID),
        "chunk_count": 3,
        "notification": None,
    }
    assert calls == [("save", 7, VERSION_ID), ("search", 7, VERSION_ID)]

def test_upload_logs_download_failure_and_returns_failed(monkeypatch, caplog):
    def fail_download(url, timeout):
        raise OSError("download failed")

    monkeypatch.setattr(upload, "urlopen", fail_download)
    response = TestClient(upload.app).post("/upload", json=REQUEST)

    assert response.status_code == 500
    assert response.json() == {
        "status": "failed",
        "document_version_id": str(VERSION_ID),
        "error_code": "DOCUMENT_PROCESSING_FAILED",
        "message": "문서를 처리하지 못했습니다.",
        "notification": None,
    }
    assert "Upload failed at download" in caplog.text

@pytest.fixture
def mock_upload_pipeline(monkeypatch):
    chunks = [
        Document(
            page_content="물리계층은 비트 전송을 담당한다."
        )
    ]

    monkeypatch.setattr(
        upload,
        "urlopen",
        lambda url, timeout: BytesIO(b"sample content"),
    )

    monkeypatch.setattr(
        upload,
        "load_file",
        lambda file, name: chunks,
    )

    monkeypatch.setattr(
        upload,
        "chunk_documents",
        lambda docs, **kwargs: docs,
    )

    monkeypatch.setattr(
        upload,
        "embed_documents",
        lambda docs: [
            [0.1] * EMBEDDING_DIM for _ in docs
        ],
    )

    monkeypatch.setattr(
        upload,
        "save_chunks",
        lambda **kwargs: ChunkSaveResult(
            chunk_count=1,
            reused=False,
        ),
    )

    monkeypatch.setattr(
        upload,
        "search_document_candidates",
        lambda **kwargs: SearchResult(
            document_version_id=kwargs["document_version_id"],
            candidates=[],
            candidate_query_ms=0,
            total_ms=0,
        ),
    )


def test_upload_returns_notification(
    monkeypatch,
    mock_upload_pipeline,
):
    related_version_id = UUID(
        "bb7686c6-0e00-4b32-b488-dabd4155ec09"
    )

    source_text = "물리계층은 비트 전송을 담당한다."
    related_text = "물리계층은 비트 전송을 수행한다."

    candidate = SimpleNamespace(
        source=SimpleNamespace(
            chunk_text=source_text,
        ),
        related=SimpleNamespace(
            chunk_text=related_text,
            document_version_id=related_version_id,
        ),
    )

    analysis = RelationAnalysisResult(
        relationship_type=RelationshipType.DUPLICATE,
        reason="두 기록이 동일한 정보를 설명합니다.",
        notification_content=NotificationContent(
            title="반복 기록 발견",
            bubble_message="이전에 작성한 내용이 있어요!",
            source_excerpt=source_text,
            related_excerpt=related_text,
        ),
    )

    monkeypatch.setattr(
        upload,
        "select_candidate",
        lambda result: candidate,
    )

    monkeypatch.setattr(
        upload,
        "analyze_relation",
        lambda candidate: analysis,
    )

    response = TestClient(upload.app).post(
        "/upload",
        json=REQUEST,
    )

    assert response.status_code == 200

    body = response.json()

    assert body["chunk_count"] == 1
    assert body["notification"] is not None

    notification = body["notification"]

    assert notification["title"] == "반복 기록 발견"
    assert len(notification["related_documents"]) == 1

    related = notification["related_documents"][0]

    assert related["relationship_type"] == "duplicate"
    assert related["related_document_version_id"] == str(
        related_version_id
    )
    assert related["connection_reason"] == analysis.reason
    assert related["source_excerpt"] == source_text
    assert related["related_excerpt"] == related_text


def test_upload_succeeds_when_search_fails(
    monkeypatch,
    mock_upload_pipeline,
):
    def failed_search(**kwargs):
        raise RuntimeError("Similarity search failed")

    monkeypatch.setattr(
        upload,
        "search_document_candidates",
        failed_search,
    )

    response = TestClient(upload.app).post(
        "/upload",
        json=REQUEST,
    )

    assert response.status_code == 200
    assert response.json()["chunk_count"] == 1
    assert response.json()["notification"] is None

def test_upload_succeeds_when_llm_fails(
    monkeypatch,
    mock_upload_pipeline,
):
    monkeypatch.setattr(
        upload,
        "select_candidate",
        lambda result: SimpleNamespace(),
    )

    monkeypatch.setattr(
        upload,
        "analyze_relation",
        lambda candidate: None,
    )

    response = TestClient(upload.app).post(
        "/upload",
        json=REQUEST,
    )

    assert response.status_code == 200
    assert response.json()["chunk_count"] == 1
    assert response.json()["notification"] is None