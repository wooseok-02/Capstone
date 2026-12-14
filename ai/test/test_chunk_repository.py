
import os
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from uuid import UUID

import numpy as np
import pytest
from psycopg import Cursor, errors
from pydantic import ValidationError

from database.connection import get_connection
from repository.chunk_repository import (
    get_saved_chunk_count,
    save_chunks,
)
from schema.chunk import ChunkRecord


def make_chunks():
    return [
        ChunkRecord(
            chunk_text="First test chunk",
            embedding=[0.1] * 384,
            page_numbers=[1, 2],
        ),
        ChunkRecord(
            chunk_text="Second test chunk",
            embedding=[0.2] * 384,
            page_numbers=None,
        ),
    ]


def test_invalid_embedding_dimension():
    with pytest.raises(ValidationError):
        ChunkRecord(
            chunk_text="Test",
            embedding=[0.1] * 383,
        )


def test_page_normalization():
    chunk = ChunkRecord(
        chunk_text="Test",
        embedding=[0.1] * 384,
        page_numbers=[2, 1, 2],
    )

    assert chunk.page_numbers == [1, 2]


@pytest.fixture
def test_document():
    required = (
        "DB_HOST",
        "DB_PORT",
        "DB_NAME",
        "DB_USER",
        "DB_PASSWORD",
        "TEST_USER_ID",
        "TEST_DOCUMENT_VERSION_ID",
        "ALLOW_DB_WRITE_TESTS",
    )

    if not all(os.getenv(key) for key in required):
        pytest.skip("Test DB configuration required")

    if os.environ["ALLOW_DB_WRITE_TESTS"] != "1":
        pytest.skip("DB write tests are disabled")

    user_id = int(os.environ["TEST_USER_ID"])

    version_id = UUID(
        os.environ["TEST_DOCUMENT_VERSION_ID"]
    )

    # 반드시 테스트 전용 문서 버전이어야 함
    with get_connection() as conn:
        count = conn.execute(
            """
            SELECT COUNT(*)
            FROM public.chunks
            WHERE document_version_id = %s
            """,
            (version_id,),
        ).fetchone()[0]

    if count != 0:
        pytest.fail(
            "Test version already contains chunks"
        )

    yield user_id, version_id

    # 테스트에서 생성한 데이터만 정리
    with get_connection() as conn:
        conn.execute(
            """
            DELETE FROM public.chunks
            WHERE user_id = %s
              AND document_version_id = %s
            """,
            (user_id, version_id),
        )


def test_save_chunks_and_pages(test_document):
    user_id, version_id = test_document

    result = save_chunks(
        user_id,
        version_id,
        make_chunks(),
    )

    assert result.chunk_count == 2
    assert result.reused is False

    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT
                chunk_index,
                chunk_text,
                embedding,
                page_numbers
            FROM public.chunks
            WHERE user_id = %s
              AND document_version_id = %s
            ORDER BY chunk_index
            """,
            (user_id, version_id),
        ).fetchall()

    assert len(rows) == 2
    assert rows[0][0] == 0
    assert rows[1][0] == 1

    assert rows[0][1] == "First test chunk"

    embedding = rows[0][2].to_numpy()

    assert len(embedding) == 384
    assert np.allclose(embedding, [0.1] * 384)

    assert rows[0][3] == [1, 2]
    assert rows[1][3] is None


def test_duplicate_request(test_document):
    user_id, version_id = test_document

    first = save_chunks(
        user_id,
        version_id,
        make_chunks(),
    )

    second = save_chunks(
        user_id,
        version_id,
        make_chunks(),
    )

    assert first.reused is False
    assert second.reused is True

    assert second.chunk_count == 2

    assert get_saved_chunk_count(
        user_id,
        version_id,
    ) == 2


def test_owner_mismatch(test_document):
    user_id, version_id = test_document

    with pytest.raises(PermissionError):
        save_chunks(
            user_id + 1,
            version_id,
            make_chunks(),
        )


def test_transaction_rollback(test_document):
    user_id, version_id = test_document

    def fail_after_first_insert(
        cursor,
        query,
        records,
    ):
        cursor.execute(query, records[0])

        # 동일 PK 조합을 다시 삽입하여
        # 실제 UNIQUE 제약조건 오류 유발
        cursor.execute(query, records[0])

    with patch.object(
        Cursor,
        "executemany",
        fail_after_first_insert,
    ):
        with pytest.raises(errors.UniqueViolation):
            save_chunks(
                user_id,
                version_id,
                make_chunks(),
            )

    assert get_saved_chunk_count(
        user_id,
        version_id,
    ) == 0


def test_concurrent_requests(test_document):
    user_id, version_id = test_document

    def save():
        return save_chunks(
            user_id,
            version_id,
            make_chunks(),
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(save),
            pool.submit(save),
        ]

        results = [
            future.result()
            for future in futures
        ]

    assert sum(
        not result.reused
        for result in results
    ) == 1

    assert all(
        result.chunk_count == 2
        for result in results
    )

    assert get_saved_chunk_count(
        user_id,
        version_id,
    ) == 2
