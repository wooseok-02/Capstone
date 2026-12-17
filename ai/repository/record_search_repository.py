import numpy as np

from database.connection import get_connection
from schema.search import (
    FolderScope,
    SearchCandidate,
)


class ScopeNotFoundError(Exception):
    pass


def validate_scope(
    user_id: int,
    scope: FolderScope | None,
) -> None:
    if scope is None:
        return

    sql = """
        SELECT 1
        FROM folders
        WHERE folder_id = %s
          AND user_id = %s
          AND status = 'registered'
    """

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql,
                (scope.folder_id, user_id),
            )

            if cur.fetchone() is None:
                raise ScopeNotFoundError(
                    "Search scope not found"
                )

            if scope.directory is not None:
                cur.execute(
                    """
                    SELECT 1
                    FROM folder_exclusions e
                    WHERE e.folder_id = %s
                      AND (
                          %s = e.relative_path
                          OR starts_with(
                              %s,
                              e.relative_path || '/'
                          )
                      )
                    """,
                    (
                        scope.folder_id,
                        scope.directory,
                        scope.directory,
                    ),
                )

                if cur.fetchone() is not None:
                    raise ScopeNotFoundError(
                        "Search scope is excluded"
                    )


def find_candidates(
    *,
    user_id: int,
    query_vector: list[float],
    scope: FolderScope | None,
    threshold: float,
    limit: int = 10,
) -> list[SearchCandidate]:

    sql = """
        WITH eligible_documents AS (
            SELECT d.document_id
            FROM documents d
            JOIN folders f
              ON f.folder_id = d.folder_id
            WHERE f.user_id = %(user_id)s
              AND f.status = 'registered'
              AND (
                  %(folder_id)s::uuid IS NULL
                  OR d.folder_id = %(folder_id)s::uuid
              )
              AND (
                  %(directory)s::text IS NULL
                  OR starts_with(
                      d.relative_path,
                      %(directory)s::text || '/'
                  )
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM folder_exclusions e
                  WHERE e.folder_id = d.folder_id
                    AND (
                        d.relative_path = e.relative_path
                        OR starts_with(
                            d.relative_path,
                            e.relative_path || '/'
                        )
                    )
              )
        ),
        latest_ready_versions AS (
            SELECT DISTINCT ON (v.document_id)
                v.document_id,
                v.document_version_id,
                v.version_no
            FROM document_versions v
            JOIN eligible_documents d
              ON d.document_id = v.document_id
            WHERE v.status = 'ready'
            ORDER BY
                v.document_id,
                v.version_no DESC
        ),
        scored_chunks AS (
            SELECT
                v.document_id,
                v.version_no,
                c.chunk_id,
                c.chunk_text,
                1 - (
                    c.embedding <=> %(vector)s
                ) AS similarity
            FROM chunks c
            JOIN latest_ready_versions v
              ON v.document_version_id =
                 c.document_version_id
            WHERE c.user_id = %(user_id)s
              AND btrim(c.chunk_text) <> ''
        ),
        best_chunks AS (
            SELECT DISTINCT ON (document_id)
                document_id,
                version_no,
                chunk_text,
                similarity
            FROM scored_chunks
            WHERE similarity >= %(threshold)s
            ORDER BY
                document_id,
                similarity DESC,
                chunk_id
        )
        SELECT
            document_id,
            version_no,
            chunk_text,
            similarity
        FROM best_chunks
        ORDER BY
            similarity DESC,
            document_id
        LIMIT %(limit)s
    """

    params = {
        "user_id": user_id,
        "folder_id": scope.folder_id if scope else None,
        "directory": scope.directory if scope else None,
        "vector": np.asarray(
            query_vector,
            dtype=np.float32,
        ),
        "threshold": threshold,
        "limit": limit,
    }

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()

    return [
        SearchCandidate(
            document_id=row[0],
            version=row[1],
            evidence_text=row[2],
            similarity=float(row[3]),
        )
        for row in rows
    ]