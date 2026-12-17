"""기록 검색, 입력 중 제안, 최근 검색어.

검색은 AI `POST /search`를 한 번 호출한다. AI가 검색과 근거 선택, 추천 이유 작성을 모두 맡고,
백엔드는 범위 검증, AI 결과 재확인, 파일명·표시 경로 추가, 검색 기록 저장을 맡는다.
"""
import logging
from uuid import UUID

from fastapi import HTTPException
from fastapi.responses import JSONResponse

from ..config import Settings
from ..core import ai_client
from ..core.security import NO_STORE
from ..database import connect
from ..schemas.search import FolderScope, SearchRequest, SuggestionQuery
from .folder_service import get_owned_folder


logger = logging.getLogger(__name__)

HISTORY_LIMIT = 10
SUGGESTION_LIMIT = 10  # 폴더, 문서 종류별 최대 개수

# 경로가 제외 경로와 같거나 그 아래면 제외한다. `{path}`에 비교할 경로 식을 넣는다.
NOT_EXCLUDED = """
    NOT EXISTS (
        SELECT 1 FROM folder_exclusions e
        WHERE e.folder_id = d.folder_id
          AND ({path} = e.relative_path OR starts_with({path}, e.relative_path || '/'))
    )"""
# 내 등록 폴더 안, 제외 경로 밖, 선택한 범위 안의 문서. 범위 값이 NULL이면 거르지 않는다.
SEARCHABLE_DOCUMENT = """
    f.user_id = %(user_id)s AND f.status = 'registered'
    AND (%(folder_id)s::uuid IS NULL OR d.folder_id = %(folder_id)s::uuid)
    AND (%(directory)s::text IS NULL OR starts_with(d.relative_path, %(directory)s::text || '/'))
    AND """ + NOT_EXCLUDED.format(path="d.relative_path")


class SearchError(Exception):
    """AI 오류를 클라이언트 응답으로 바꾼 것. Retry-After 헤더를 함께 보내야 해서 HTTPException 대신 쓴다."""

    def __init__(self, status_code: int, detail: str, retry_after: str | None = None):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
        self.retry_after = retry_after

    def response(self) -> JSONResponse:
        headers = dict(NO_STORE)
        if self.retry_after:
            headers["Retry-After"] = self.retry_after
        return JSONResponse({"detail": self.detail}, status_code=self.status_code, headers=headers)


def _scope_params(user_id: int, scope: FolderScope | None) -> dict:
    return {
        "user_id": user_id,
        "folder_id": scope.folder_id if scope else None,
        "directory": scope.directory if scope else None,
    }


def validate_scope(db, user_id: int, scope: FolderScope | None) -> None:
    """내 등록 폴더이고, 디렉터리를 골랐다면 그 아래에 제외되지 않은 문서가 있어야 한다."""
    if scope is None:
        return
    get_owned_folder(db, user_id, scope.folder_id)
    if scope.directory is None:
        return
    found = db.execute(f"""
        SELECT 1 FROM documents d
        WHERE d.folder_id = %(folder_id)s AND starts_with(d.relative_path, %(directory)s::text || '/')
          AND {NOT_EXCLUDED.format(path="d.relative_path")}
        LIMIT 1
        """, {"folder_id": scope.folder_id, "directory": scope.directory}).fetchone()
    if found is None:
        # 없는 디렉터리와 제외한 디렉터리를 구분하지 않는다.
        raise HTTPException(404, "선택할 수 있는 폴더 범위가 아닙니다.")


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_suggestions(db, user_id: int, params: SuggestionQuery) -> list[dict]:
    scope = params.scope()
    validate_scope(db, user_id, scope)
    values = {**_scope_params(user_id, scope), "pattern": f"%{_escape_like(params.q)}%",
              "prefix": f"{_escape_like(params.q)}%", "limit": SUGGESTION_LIMIT}
    # 검색할 수 있는(분석이 끝난 버전이 있는) 문서만 대상으로 한다. 본문은 보지 않는다.
    documents_cte = f"""
        WITH docs AS (
            SELECT d.folder_id, d.relative_path, d.file_name
            FROM documents d JOIN folders f USING (folder_id)
            WHERE {SEARCHABLE_DOCUMENT}
              AND EXISTS (
                  SELECT 1 FROM document_versions v WHERE v.document_id = d.document_id AND v.status = 'ready'
              )
        )"""
    folders = []
    if scope is None:
        folders = db.execute("""
            SELECT folder_id, NULL::text AS directory, folder_name AS name FROM folders
            WHERE user_id = %(user_id)s AND status = 'registered' AND folder_name ILIKE %(pattern)s
            ORDER BY folder_name ILIKE %(prefix)s DESC, length(folder_name), folder_name, folder_id
            LIMIT %(limit)s
            """, values).fetchall()
    # 문서 경로의 상위 디렉터리를 모두 뽑아 마지막 이름으로 찾는다. 범위를 골랐다면 그보다 아래만 보여 준다.
    directories = db.execute(documents_cte + """
        , dirs AS (
            SELECT DISTINCT docs.folder_id,
                   array_to_string(p.parts[1:g.n], '/') AS directory, p.parts[g.n] AS name
            FROM docs
            CROSS JOIN LATERAL string_to_array(docs.relative_path, '/') AS p(parts)
            CROSS JOIN LATERAL generate_series(1, cardinality(p.parts) - 1) AS g(n)
        )
        SELECT folder_id, directory, name FROM dirs
        WHERE name ILIKE %(pattern)s
          AND (%(directory)s::text IS NULL OR starts_with(directory, %(directory)s::text || '/'))
        ORDER BY name ILIKE %(prefix)s DESC, length(directory), directory, folder_id
        LIMIT %(limit)s
        """, values).fetchall()
    documents = db.execute(documents_cte + """
        SELECT file_name AS name FROM docs WHERE file_name ILIKE %(pattern)s
        GROUP BY file_name
        ORDER BY file_name ILIKE %(prefix)s DESC, length(file_name), file_name
        LIMIT %(limit)s
        """, values).fetchall()

    folder_items = [
        {"kind": "folder", "text": row["name"],
         "scope": {"folder_id": row["folder_id"], "directory": row["directory"]}}
        for row in (folders + directories)[:SUGGESTION_LIMIT]
    ]
    return folder_items + [{"kind": "document", "text": row["name"]} for row in documents]


def _ai_error(error: ai_client.AIError) -> SearchError:
    logger.warning("AI search failed: code=%s status=%s", error.code, error.status_code)
    if error.status_code == 429:
        return SearchError(429, "검색 요청이 많습니다. 잠시 후 다시 시도하세요.", error.retry_after)
    if error.code != "AI_INVALID_RESPONSE" and (error.status_code is None or error.status_code >= 500):
        # 연결 실패, 시간 초과, AI 내부 오류. 부분 결과는 보내지 않는다.
        return SearchError(503, "검색 서비스를 일시적으로 이용할 수 없습니다.")
    # 200인데 형식이 다르거나, 401(인증 설정)·404·422처럼 백엔드가 보낸 요청이 계약과 어긋난 경우.
    return SearchError(502, "검색 결과를 처리하지 못했습니다.")


def _attach_documents(db, user_id: int, scope: FolderScope | None, hits: list[dict]) -> list[dict]:
    """AI 결과를 다시 확인한다. 내 문서이고, 범위 안이고, 최신 ready 버전이 아니면 결과에서 뺀다."""
    if not hits:
        return []
    rows = db.execute(f"""
        SELECT d.document_id, d.file_name, d.relative_path, f.folder_name, latest.version_no
        FROM documents d
        JOIN folders f USING (folder_id)
        JOIN LATERAL (
            SELECT max(v.version_no) AS version_no FROM document_versions v
            WHERE v.document_id = d.document_id AND v.status = 'ready'
        ) latest ON latest.version_no IS NOT NULL
        WHERE d.document_id = ANY(%(document_ids)s) AND {SEARCHABLE_DOCUMENT}
        """, {**_scope_params(user_id, scope), "document_ids": [hit["document_id"] for hit in hits]}).fetchall()
    documents = {row["document_id"]: row for row in rows}
    results, seen = [], set()
    for hit in hits:
        document = documents.get(hit["document_id"])
        if document is None or document["version_no"] != hit["version"] or hit["document_id"] in seen:
            continue
        seen.add(hit["document_id"])
        results.append({
            "document_id": hit["document_id"],
            "version": hit["version"],
            "file_name": document["file_name"],
            "display_path": f"{document['folder_name']}/{document['relative_path']}",
            "evidence_text": hit["evidence_text"],
            "recommendation_reason": hit["recommendation_reason"],
        })
    if len(results) != len(hits):
        logger.warning("dropped AI search results: returned=%d kept=%d", len(hits), len(results))
    return results


def search(settings: Settings, user_id: int, body: SearchRequest) -> list[dict]:
    if not ai_client.search_configured(settings):
        raise HTTPException(503, "검색 서비스를 일시적으로 이용할 수 없습니다.")
    with connect(settings) as db:
        validate_scope(db, user_id, body.scope)
    # AI 응답(최대 AI_SEARCH_TIMEOUT_SECONDS)을 기다리는 동안 DB 연결을 붙잡지 않는다.
    try:
        hits = ai_client.search_records(settings, user_id, body.query, body.scope.to_ai() if body.scope else None)
    except ai_client.AIError as error:
        raise _ai_error(error) from None
    with connect(settings) as db:
        results = _attach_documents(db, user_id, body.scope, hits)
        record_search(db, user_id, body.query)
    return results


def record_search(db, user_id: int, query: str) -> None:
    """검색어를 최신으로 올리고 사용자별 최근 HISTORY_LIMIT개만 남긴다."""
    db.execute("""
        INSERT INTO search_history (user_id, query, searched_at) VALUES (%s, %s, clock_timestamp())
        ON CONFLICT (user_id, query) DO UPDATE SET searched_at = clock_timestamp()
        """, (user_id, query))
    db.execute("""
        DELETE FROM search_history
        WHERE user_id = %(user_id)s AND search_history_id NOT IN (
            SELECT search_history_id FROM search_history WHERE user_id = %(user_id)s
            ORDER BY searched_at DESC, search_history_id LIMIT %(limit)s
        )
        """, {"user_id": user_id, "limit": HISTORY_LIMIT})


def list_history(db, user_id: int) -> list[dict]:
    return db.execute("""
        SELECT search_history_id AS id, query, searched_at FROM search_history
        WHERE user_id = %s ORDER BY searched_at DESC, search_history_id LIMIT %s
        """, (user_id, HISTORY_LIMIT)).fetchall()


def clear_history(db, user_id: int) -> None:
    db.execute("DELETE FROM search_history WHERE user_id = %s", (user_id,))


def delete_history(db, user_id: int, history_id: UUID) -> None:
    deleted = db.execute("""
        DELETE FROM search_history WHERE search_history_id = %s AND user_id = %s RETURNING 1
        """, (history_id, user_id)).fetchone()
    if deleted is None:
        raise HTTPException(404, "검색 기록을 찾을 수 없습니다.")
