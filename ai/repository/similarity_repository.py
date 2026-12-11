from psycopg.rows import dict_row

from schema.chunk import EMBEDDING_DIM


def load_search_source(conn, *, user_id, document_version_id):
    row = conn.execute(
        """
        SELECT dv.document_id
        FROM public.document_versions AS dv
        JOIN public.documents AS d ON d.document_id = dv.document_id
        JOIN public.folders AS f ON f.folder_id = d.folder_id
        WHERE dv.document_version_id = %s AND f.user_id = %s
        """,
        (document_version_id, user_id),
    ).fetchone()
    if row is None:
        raise LookupError("Search source is unavailable")
    return row[0]


def search_candidate_pairs(
    conn, *, user_id, document_version_id, source_document_id,
):
    params = {
        "user_id": user_id,
        "version_id": document_version_id,
        "document_id": source_document_id,
        "dim": EMBEDDING_DIM,
    }

    # 차원과 norm이 유효한 입력만 먼저 확정한 뒤 거리를 계산한다.
    query = """
        WITH source_chunks AS MATERIALIZED (
            SELECT chunk_index, chunk_text, page_numbers, embedding
            FROM public.chunks
            WHERE user_id = %(user_id)s
              AND document_version_id = %(version_id)s
              AND vector_dims(embedding) = %(dim)s
              AND vector_norm(embedding) > 0
        ), candidate_chunks AS MATERIALIZED (
            SELECT dv.document_id, c.document_version_id,
                   c.chunk_index, c.chunk_text, c.page_numbers, c.embedding
            FROM public.chunks AS c
            JOIN public.document_versions AS dv USING (document_version_id)
            JOIN public.documents AS d ON d.document_id = dv.document_id
            JOIN public.folders AS f ON f.folder_id = d.folder_id
            WHERE c.user_id = %(user_id)s AND f.user_id = %(user_id)s
              AND dv.document_id <> %(document_id)s
              AND vector_dims(c.embedding) = %(dim)s
              AND vector_norm(c.embedding) > 0
        ), scored_pairs AS (
            SELECT s.chunk_index AS source_chunk_index,
                   s.chunk_text AS source_chunk_text,
                   s.page_numbers AS source_page_numbers,
                   c.document_id AS related_document_id,
                   c.document_version_id AS related_document_version_id,
                   c.chunk_index AS related_chunk_index,
                   c.chunk_text AS related_chunk_text,
                   c.page_numbers AS related_page_numbers,
                   s.embedding <=> c.embedding AS cosine_distance
            FROM source_chunks AS s CROSS JOIN candidate_chunks AS c
        ), ranked_pairs AS (
            SELECT scored_pairs.*,
                   ROW_NUMBER() OVER (
                       PARTITION BY related_document_version_id, related_chunk_index
                       ORDER BY cosine_distance, source_chunk_index
                   ) AS pair_rank
            FROM scored_pairs
            WHERE cosine_distance BETWEEN 0 AND 2
        )
        SELECT *, 1 - cosine_distance AS similarity_score
        FROM ranked_pairs
        WHERE pair_rank = 1
        ORDER BY cosine_distance, related_document_version_id, related_chunk_index
        LIMIT 3
    """

    with conn.cursor(row_factory=dict_row) as cursor:
        cursor.execute(query, params)
        return cursor.fetchall()