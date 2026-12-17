import unittest
from contextlib import contextmanager
from unittest.mock import MagicMock, patch
from uuid import UUID, uuid4

import httpx
from fastapi.testclient import TestClient

from backend.app.config import Settings, get_settings
from backend.app.core import ai_client
from backend.app.core.auth import get_current_user_id
from backend.app.core.security import ACCESS_AUDIENCE, encode_token
from backend.app.main import app
from backend.app.schemas.search import FolderScope
from backend.app.services import search_service
from test_notification_service import NotificationDatabaseFixture


SEARCH = "/api/v1/search"
FOLDER_ID = "22222222-2222-4222-8222-222222222222"
DOCUMENT_ID = UUID("11111111-1111-4111-8111-111111111111")
REAL_SEARCH_RECORDS = ai_client.search_records


def search_settings(**overrides):
    return Settings(**{
        "database_url": "", "jwt_secret": "search-test-secret-with-more-than-32-bytes",
        "ai_search_url": "https://ai.example.com/search", "ai_modal_key": "test-key", "ai_modal_secret": "test-secret",
    } | overrides)


def ai_hit(document_id=DOCUMENT_ID, version=1, evidence="근거 원문", reason="연결 이유"):
    return {"document_id": document_id, "version": version, "evidence_text": evidence, "recommendation_reason": reason}


class SearchApiWithoutDatabaseTest(unittest.TestCase):
    """요청 검증과 AI 오류 변환. DB 작업은 가짜로 바꾸고 무엇을 호출하는지만 본다."""

    def setUp(self):
        self.settings = search_settings()
        self.enterContext(patch.dict(app.dependency_overrides, {
            get_settings: lambda: self.settings, get_current_user_id: lambda: 7,
        }))
        self.db = MagicMock()
        self.enterContext(patch("backend.app.services.search_service.connect", self._connect))
        self.validate = self.enterContext(patch("backend.app.services.search_service.validate_scope"))
        self.attach = self.enterContext(patch(
            "backend.app.services.search_service._attach_documents", side_effect=lambda db, user, scope, hits: [],
        ))
        self.record = self.enterContext(patch("backend.app.services.search_service.record_search"))
        self.ai = self.enterContext(patch("backend.app.services.search_service.ai_client.search_records"))
        self.client = self.enterContext(TestClient(app))

    @contextmanager
    def _connect(self, settings):
        yield self.db

    def test_rejects_blank_long_and_unsafe_input(self):
        bad_bodies = [
            {"query": "   "},
            {"query": "가" * 2001},
            {"query": "예산", "scope": {"folder_id": "not-a-uuid"}},
            {"query": "예산", "scope": {"folder_id": FOLDER_ID, "directory": "/재무"}},
            {"query": "예산", "scope": {"folder_id": FOLDER_ID, "directory": "C:/재무"}},
            {"query": "예산", "scope": {"folder_id": FOLDER_ID, "directory": "재무/../비밀"}},
            {"query": "예산", "scope": {"folder_id": FOLDER_ID, "directory": ""}},
        ]
        for body in bad_bodies:
            with self.subTest(body=body):
                self.assertEqual(self.client.post(SEARCH, json=body).status_code, 422)
        self.ai.assert_not_called()

        for params in ({"q": " "}, {"q": "재무", "directory": "재무"}, {"q": "재무", "folder_id": FOLDER_ID,
                                                                           "directory": "../x"}):
            with self.subTest(params=params):
                self.assertEqual(self.client.get(f"{SEARCH}/suggestions", params=params).status_code, 422)

    def test_calls_ai_once_with_trimmed_query_and_scope_then_records_history(self):
        self.ai.return_value = [ai_hit()]
        self.attach.side_effect = None
        self.attach.return_value = [{
            "document_id": DOCUMENT_ID, "version": 1, "file_name": "2026년재무.pdf",
            "display_path": "캡스톤/재무/2026년재무.pdf", "evidence_text": "근거 원문", "recommendation_reason": "연결 이유",
        }]

        response = self.client.post(SEARCH, json={
            "query": "  예산 변화 ", "scope": {"folder_id": FOLDER_ID, "directory": "재무\\2026"},
        })

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.json()["results"][0]["display_path"], "캡스톤/재무/2026년재무.pdf")
        self.ai.assert_called_once_with(self.settings, 7, "예산 변화", {"folder_id": FOLDER_ID, "directory": "재무/2026"})
        self.record.assert_called_once_with(self.db, 7, "예산 변화")

    def test_records_history_even_when_there_are_no_results(self):
        self.ai.return_value = []

        response = self.client.post(SEARCH, json={"query": "없는 내용"})

        self.assertEqual(response.json(), {"results": []})
        self.ai.assert_called_once_with(self.settings, 7, "없는 내용", None)
        self.record.assert_called_once_with(self.db, 7, "없는 내용")

    def test_maps_ai_errors_without_partial_results_or_history(self):
        cases = [
            (ai_client.AIError("AI_HTTP_429", 429, "12"), 429, "12"),
            (ai_client.AIError("AI_HTTP_429", 429, None), 429, None),
            (ai_client.AIError("AI_UNREACHABLE"), 503, None),  # 연결 실패·시간 초과
            (ai_client.AIError("AI_HTTP_500", 500), 503, None),
            (ai_client.AIError("AI_HTTP_503", 503), 503, None),
            (ai_client.AIError("AI_INVALID_RESPONSE"), 502, None),  # 200인데 형식이 다름
            (ai_client.AIError("AI_HTTP_401", 401), 502, None),
            (ai_client.AIError("AI_HTTP_422", 422), 502, None),
        ]
        for error, status, retry_after in cases:
            with self.subTest(code=error.code, status=error.status_code):
                self.ai.side_effect = error
                response = self.client.post(SEARCH, json={"query": "예산"})
                self.assertEqual(response.status_code, status, response.text)
                self.assertEqual(response.headers.get("Retry-After"), retry_after)
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertNotIn("results", response.json())
        self.record.assert_not_called()

    def test_invalid_ai_response_body_is_502(self):
        self.ai.side_effect = REAL_SEARCH_RECORDS
        with patch("backend.app.core.ai_client.httpx.post") as post:
            post.return_value = httpx.Response(
                200, json={"results": [{"document_id": "x"}]}, request=httpx.Request("POST", "https://ai.example.com"),
            )
            response = self.client.post(SEARCH, json={"query": "예산"})
        self.assertEqual(response.status_code, 502, response.text)
        self.record.assert_not_called()

    def test_returns_503_when_ai_search_is_not_configured(self):
        self.settings = search_settings(ai_search_url="")

        response = self.client.post(SEARCH, json={"query": "예산"})

        self.assertEqual(response.status_code, 503)
        self.ai.assert_not_called()


class SearchDatabaseTest(NotificationDatabaseFixture):
    """실제 SQL. NOTIFICATION_TEST_DATABASE_URL의 테스트 DB에서 실행하고 끝나면 롤백한다.
    테스트 DB에 search_history 테이블이 있어야 한다(docs/DB_SCHEMA.md의 생성 SQL)."""

    def setUp(self):
        super().setUp()
        self.settings = search_settings()
        self.enterContext(patch.dict(app.dependency_overrides, {get_settings: lambda: self.settings}))
        for target in ("backend.app.core.auth.connect", "backend.app.routers.search.connect",
                       "backend.app.services.search_service.connect"):
            self.enterContext(patch(target, self._connect))
        self.ai = self.enterContext(patch("backend.app.services.search_service.ai_client.search_records"))
        self.client = self.enterContext(TestClient(app))
        self.headers = self._auth_headers(self.user_id)
        self.db.execute("UPDATE folders SET folder_name = '캡스톤' WHERE folder_id = %s", (self.folder_id,))

    @contextmanager
    def _connect(self, settings):
        with self.db.transaction():
            yield self.db

    def _auth_headers(self, user_id):
        session = self.db.execute("""
            INSERT INTO refresh_token (user_id, token_hash, expires_at)
            VALUES (%s, %s, CURRENT_TIMESTAMP + INTERVAL '1 hour') RETURNING id
            """, (user_id, uuid4().hex * 2)).fetchone()
        token = encode_token(self.settings, ACCESS_AUDIENCE, 600, {"sub": str(user_id), "sid": str(session["id"])})
        return {"Authorization": f"Bearer {token}"}

    def _document(self, path, folder_id=None, statuses=("ready",)):
        """버전 상태를 차례로 만든다. 문서 ID를 돌려준다."""
        document_id = self.db.execute("""
            INSERT INTO documents (folder_id, relative_path, file_name) VALUES (%s, %s, %s) RETURNING document_id
            """, (folder_id or self.folder_id, path, path.rsplit("/", 1)[-1])).fetchone()["document_id"]
        for number, status in enumerate(statuses, start=1):
            self.db.execute("""
                INSERT INTO document_versions (document_id, version_no, object_key, file_size, sha256, mime_type, status)
                VALUES (%s, %s, %s, 100, %s, 'text/markdown', %s)
                """, (document_id, number, f"test/{document_id}/v{number}", "a" * 64, status))
        return document_id

    def _exclude(self, path, folder_id=None):
        self.db.execute("INSERT INTO folder_exclusions (folder_id, relative_path) VALUES (%s, %s)",
                        (folder_id or self.folder_id, path))

    def _search(self, body, status=200):
        response = self.client.post(SEARCH, json=body, headers=self.headers)
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def _history(self, user_id=None):
        return [row["query"] for row in self.db.execute("""
            SELECT query FROM search_history WHERE user_id = %s ORDER BY searched_at DESC
            """, (user_id or self.user_id,)).fetchall()]

    def test_scope_must_be_my_registered_folder_and_a_visible_directory(self):
        other_folder = self._create_folder(self._create_user())
        disconnected = self._create_folder(self.user_id)
        self.db.execute("UPDATE folders SET status = 'disconnected' WHERE folder_id = %s", (disconnected,))
        self._document("재무/2026/예산.md")
        self._document("비밀/메모.md")
        self._exclude("비밀")

        for scope in ({"folder_id": str(other_folder)}, {"folder_id": str(disconnected)},
                      {"folder_id": str(self.folder_id), "directory": "없는폴더"},
                      {"folder_id": str(self.folder_id), "directory": "재무/2026/예산.md"},
                      {"folder_id": str(self.folder_id), "directory": "비밀"}):
            with self.subTest(scope=scope):
                self._search({"query": "예산", "scope": scope}, status=404)
        self.ai.assert_not_called()

        for directory in (None, "재무", "재무/2026"):
            with self.subTest(directory=directory):
                search_service.validate_scope(self.db, self.user_id, FolderScope(
                    folder_id=self.folder_id, directory=directory,
                ))

    def test_rechecks_ai_results_and_adds_file_name_and_display_path(self):
        good = self._document("재무/2026년재무.pdf")
        old_version = self._document("재무/작년.pdf", statuses=("ready", "ready"))
        newer_not_ready = self._document("재무/분석중.pdf", statuses=("ready", "processing"))
        outside_scope = self._document("회의/회의록.md")
        excluded = self._document("재무/비밀/급여.md")
        self._exclude("재무/비밀")
        others = self._document("재무/남의것.md", folder_id=self._create_folder(self._create_user()))
        self.ai.return_value = [
            ai_hit(good), ai_hit(old_version, 1), ai_hit(newer_not_ready, 1), ai_hit(outside_scope),
            ai_hit(excluded), ai_hit(others), ai_hit(uuid4()), ai_hit(good, evidence="중복"),
        ]

        data = self._search({"query": "예산", "scope": {"folder_id": str(self.folder_id), "directory": "재무"}})

        self.assertEqual(data["results"], [
            {"document_id": str(good), "version": 1, "file_name": "2026년재무.pdf",
             "display_path": "캡스톤/재무/2026년재무.pdf", "evidence_text": "근거 원문", "recommendation_reason": "연결 이유"},
            {"document_id": str(newer_not_ready), "version": 1, "file_name": "분석중.pdf",
             "display_path": "캡스톤/재무/분석중.pdf", "evidence_text": "근거 원문", "recommendation_reason": "연결 이유"},
        ])
        self.ai.assert_called_once_with(self.settings, self.user_id, "예산",
                                        {"folder_id": str(self.folder_id), "directory": "재무"})

    def test_history_moves_repeated_query_up_and_keeps_latest_ten(self):
        self.ai.return_value = []
        for number in range(12):
            self._search({"query": f"검색 {number}"})
        self._search({"query": "검색 5"})

        expected = ["검색 5", "검색 11", "검색 10", "검색 9", "검색 8", "검색 7", "검색 6", "검색 4", "검색 3", "검색 2"]
        self.assertEqual(self._history(), expected)
        response = self.client.get(f"{SEARCH}/history", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        items = response.json()["recent_searches"]
        self.assertEqual([item["query"] for item in items], expected)
        self.assertEqual(set(items[0]), {"id", "query", "searched_at"})

    def test_failed_search_does_not_touch_history(self):
        self.ai.side_effect = ai_client.AIError("AI_UNREACHABLE")
        self._search({"query": "예산"}, status=503)
        self.assertEqual(self._history(), [])

    def test_delete_history_only_affects_my_rows(self):
        other_user = self._create_user()
        for user_id, query in ((self.user_id, "하나"), (self.user_id, "둘"), (other_user, "남의 검색")):
            search_service.record_search(self.db, user_id, query)
        mine = {row["query"]: row["id"] for row in search_service.list_history(self.db, self.user_id)}
        others = search_service.list_history(self.db, other_user)[0]["id"]

        self.assertEqual(self.client.delete(f"{SEARCH}/history/{others}", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.delete(f"{SEARCH}/history/{uuid4()}", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.delete(f"{SEARCH}/history/{mine['하나']}", headers=self.headers).status_code, 204)
        self.assertEqual(self._history(), ["둘"])
        self.assertEqual(self.client.delete(f"{SEARCH}/history", headers=self.headers).status_code, 204)
        self.assertEqual(self._history(), [])
        self.assertEqual(self._history(other_user), ["남의 검색"])

    def _suggest(self, status=200, **params):
        response = self.client.get(f"{SEARCH}/suggestions", params=params, headers=self.headers)
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def test_suggests_matching_folders_directories_and_titles_only(self):
        self.db.execute("UPDATE folders SET folder_name = '재무팀' WHERE folder_id = %s", (self.folder_id,))
        self._document("재무/2026/2026년재무.pdf")
        self._document("재무/2026/재무 초안.md", statuses=("processing",))  # 아직 검색할 수 없음
        self._document("숨김/재무메모.md")
        self._exclude("숨김")
        self._document("재무.md", folder_id=self._create_folder(self._create_user()))

        data = self._suggest(q="재무")

        self.assertEqual(data["suggestions"], [
            {"kind": "folder", "text": "재무팀", "scope": {"folder_id": str(self.folder_id)}},
            {"kind": "folder", "text": "재무", "scope": {"folder_id": str(self.folder_id), "directory": "재무"}},
            {"kind": "document", "text": "2026년재무.pdf"},
        ])

    def test_suggestions_inside_scope_show_only_deeper_directories(self):
        self._document("재무/2026/재무 보고/결산.md")
        self._document("회의/재무 회의.md")

        data = self._suggest(q="재무", folder_id=str(self.folder_id), directory="재무")

        self.assertEqual(data["suggestions"], [
            {"kind": "folder", "text": "재무 보고",
             "scope": {"folder_id": str(self.folder_id), "directory": "재무/2026/재무 보고"}},
        ])
        self._suggest(status=404, q="재무", folder_id=str(self.folder_id), directory="없음")

    def test_suggestions_treat_like_wildcards_as_text(self):
        self._document("문서/100% 달성.md")
        self._document("문서/1000 달성.md")

        self.assertEqual(self._suggest(q="0%")["suggestions"], [{"kind": "document", "text": "100% 달성.md"}])
        self.assertEqual(self._suggest(q="_")["suggestions"], [])


if __name__ == "__main__":
    unittest.main()
