from io import BytesIO
from uuid import UUID

from fastapi.testclient import TestClient
from langchain_core.documents import Document

import api.upload as upload
from schema.chunk import EMBEDDING_DIM, ChunkSaveResult
from schema.similarity import SearchResult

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
