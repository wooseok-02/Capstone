# 무슨 데이터를 어떻게 조회하고 저장할 것인가?
from uuid import UUID

import numpy as np

from database.connection import get_connection
from schema.chunk import ChunkRecord, ChunkSaveResult


def _validate_owner(conn, user_id, document_version_id):
    query = """
        SELECT f.user_id
        FROM public.document_versions AS dv
        JOIN public.documents AS d
            ON dv.document_id = d.document_id
        JOIN public.folders AS f
            ON d.folder_id = f.folder_id
        WHERE dv.document_version_id = %s
    """

    row = conn.execute(
        query,
        (document_version_id,),
    ).fetchone()

    if row is None:
        raise ValueError("Document version not found")

    if row[0] != user_id:
        raise PermissionError(
            "Document ownership mismatch"
        )


def _lock_version(conn, document_version_id):
    query = """
        SELECT pg_advisory_xact_lock(
            hashtextextended(%s, 0)
        )
    """

    conn.execute(
        query,
        (str(document_version_id),),
    )


def _count_existing_chunks(
    conn,
    user_id,
    document_version_id,
):
    query = """
        SELECT COUNT(*)
        FROM public.chunks
        WHERE user_id = %s
          AND document_version_id = %s
    """

    row = conn.execute(
        query,
        (user_id, document_version_id),
    ).fetchone()

    return int(row[0])


def get_saved_chunk_count(
    user_id: int,
    document_version_id: UUID,
) -> int:

    with get_connection() as conn:
        _validate_owner(
            conn,
            user_id,
            document_version_id,
        )

        return _count_existing_chunks(
            conn,
            user_id,
            document_version_id,
        )


def save_chunks(
    user_id: int,
    document_version_id: UUID,
    chunks: list[ChunkRecord],
) -> ChunkSaveResult:

    if not chunks:
        raise ValueError("No chunks to save")

    insert_query = """
        INSERT INTO public.chunks (
            document_version_id,
            chunk_index,
            chunk_text,
            embedding,
            user_id,
            page_numbers
        )
        VALUES (%s, %s, %s, %s, %s, %s)
    """

    with get_connection() as conn:
        _lock_version(conn, document_version_id)

        _validate_owner(
            conn,
            user_id,
            document_version_id,
        )

        existing_count = _count_existing_chunks(
            conn,
            user_id,
            document_version_id,
        )

        if existing_count > 0:
            return ChunkSaveResult(
                chunk_count=existing_count,
                reused=True,
            )

        records = [
            (
                document_version_id,
                index,
                chunk.chunk_text,
                np.asarray(
                    chunk.embedding,
                    dtype=np.float32,
                ),
                user_id,
                chunk.page_numbers,
            )
            for index, chunk in enumerate(chunks)
        ]

        with conn.cursor() as cursor:
            cursor.executemany(
                insert_query,
                records,
            )

        return ChunkSaveResult(
            chunk_count=len(records),
            reused=False,
        )
