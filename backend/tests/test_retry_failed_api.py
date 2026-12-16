from contextlib import contextmanager
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app.config import Settings, get_settings
from backend.app.core.security import ACCESS_AUDIENCE, encode_token
from backend.app.main import app
from test_notification_service import NotificationDatabaseFixture


class RetryFailedApiTest(NotificationDatabaseFixture):
    def setUp(self):
        super().setUp()
        self.settings = Settings(
            database_url="", jwt_secret="retry-test-secret-with-more-than-32-bytes",
            ai_process_url="https://ai.example.com/upload", ai_modal_key="test-key", ai_modal_secret="test-secret",
        )
        self.enterContext(patch.dict(app.dependency_overrides, {get_settings: lambda: self.settings}))
        self.enterContext(patch("backend.app.core.auth.connect", self._connect))
        self.enterContext(patch("backend.app.routers.folders.connect", self._connect))
        self.enterContext(patch("backend.app.services.document_service.connect", self._connect))
        # AI를 호출하지 않고 어떤 버전을 어떤 순서로 처리하려는지만 확인한다.
        self.processed = self.enterContext(patch("backend.app.services.document_service.process_version"))
        self.client = self.enterContext(TestClient(app))
        self.headers = self._auth_headers(self.user_id)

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

    def _version(self, name, status, error_code=None, folder_id=None):
        version_id = self._create_version(folder_id or self.folder_id, name)
        self.db.execute("""
            UPDATE document_versions SET status = %s, error_code = %s WHERE document_version_id = %s
            """, (status, error_code, version_id))
        return version_id

    def _row(self, version_id):
        return self.db.execute("""
            SELECT status, error_code FROM document_versions WHERE document_version_id = %s
            """, (version_id,)).fetchone()

    def _retry(self, status=202, headers=None):
        response = self.client.post(f"/api/v1/folders/{self.folder_id}/retry-failed", headers=headers or self.headers)
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def _processed_ids(self):
        return [call.args[1] for call in self.processed.call_args_list]

    def test_separates_reprocessing_and_reupload(self):
        second = self._version("b.md", "processing_failed", "AI_UNREACHABLE")
        first = self._version("a.md", "processing_failed", "AI_PROCESSING_FAILED")
        upload_failed = self._version("c.md", "upload_failed", "OBJECT_NOT_FOUND")
        pending = self._version("d.md", "upload_pending")
        untouched = [self._version(f"{status}.md", status) for status in ("uploaded", "processing", "ready")]

        body = self._retry()

        self.assertEqual(
            [(item["relative_path"], item["status"], item["error_code"]) for item in body["reprocessing"]],
            [("a.md", "processing", "AI_PROCESSING_FAILED"), ("b.md", "processing", "AI_UNREACHABLE")],
        )
        self.assertEqual(
            [(item["relative_path"], item["status"]) for item in body["reupload_required"]],
            [("c.md", "upload_failed"), ("d.md", "upload_pending")],
        )
        self.assertEqual(self._processed_ids(), [first, second])
        self.assertEqual(self._row(first), {"status": "processing", "error_code": None})
        self.assertEqual(self._row(upload_failed), {"status": "upload_failed", "error_code": "OBJECT_NOT_FOUND"})
        self.assertEqual(self._row(pending)["status"], "upload_pending")
        self.assertEqual([self._row(item)["status"] for item in untouched], ["uploaded", "processing", "ready"])

    def test_second_request_does_not_start_twice(self):
        self._version("a.md", "processing_failed")
        self._retry()
        self.assertEqual(self._retry()["reprocessing"], [])
        self.assertEqual(len(self._processed_ids()), 1)

    def test_no_failures_returns_empty_lists(self):
        body = self._retry()
        self.assertEqual((body["reprocessing"], body["reupload_required"]), ([], []))
        self.assertEqual(self._processed_ids(), [])

    def test_uses_only_latest_version(self):
        old = self._version("a.md", "processing_failed")
        self.db.execute("""
            INSERT INTO document_versions (document_id, version_no, object_key, file_size, sha256, mime_type, status)
            SELECT document_id, 2, object_key || '-2', 100, %s, mime_type, 'ready'
            FROM document_versions WHERE document_version_id = %s
            """, ("b" * 64, old))
        body = self._retry()
        self.assertEqual((body["reprocessing"], body["reupload_required"]), ([], []))
        self.assertEqual(self._row(old)["status"], "processing_failed")

    def test_skips_excluded_and_other_folders(self):
        excluded = self._version("비공개/a.md", "processing_failed")
        similar = self._version("비공개2/b.md", "processing_failed")
        other = self._version("c.md", "processing_failed", folder_id=self._create_folder(self.user_id))
        self.db.execute("""
            INSERT INTO folder_exclusions (folder_id, relative_path) VALUES (%s, '비공개')
            """, (self.folder_id,))
        self._retry()
        self.assertEqual(self._processed_ids(), [similar])
        self.assertEqual([self._row(item)["status"] for item in (excluded, other)], ["processing_failed"] * 2)

    def test_rejects_other_user_and_disconnected_folder(self):
        failed = self._version("a.md", "processing_failed")
        self._retry(404, headers=self._auth_headers(self._create_user()))
        self.db.execute("UPDATE folders SET status = 'disconnected' WHERE folder_id = %s", (self.folder_id,))
        self._retry(404)
        self.assertEqual(self._row(failed)["status"], "processing_failed")

    def test_ai_not_configured_changes_nothing(self):
        failed = self._version("a.md", "processing_failed")
        self.settings = Settings(database_url="", jwt_secret=self.settings.jwt_secret)
        self._retry(503)
        self.assertEqual(self._row(failed)["status"], "processing_failed")
        self.assertEqual(self._processed_ids(), [])

    def test_continues_after_one_version_raises(self):
        first = self._version("a.md", "processing_failed")
        second = self._version("b.md", "processing_failed")
        self.processed.side_effect = [RuntimeError("DB 연결 실패"), None]
        with self.assertLogs("backend.app.services.document_service", "ERROR") as logs:
            self._retry()
        self.assertEqual(self._processed_ids(), [first, second])
        self.assertIn(str(first), logs.records[0].getMessage())
        self.assertEqual(self._row(first), {"status": "processing_failed", "error_code": "PROCESSING_ERROR"})
        self.assertEqual(self._row(second), {"status": "processing", "error_code": None})

    def test_continues_when_failure_status_cannot_be_saved(self):
        first = self._version("a.md", "processing_failed")
        second = self._version("b.md", "processing_failed")
        third = self._version("c.md", "processing_failed")
        self.processed.side_effect = [RuntimeError("등록 실패"), None, None]
        with patch("backend.app.services.document_service._mark_failed", side_effect=RuntimeError("저장 실패")):
            with self.assertLogs("backend.app.services.document_service", "ERROR") as logs:
                self._retry()
        self.assertEqual(self._processed_ids(), [first, second, third])
        self.assertEqual(len(logs.records), 2)
        for record in logs.records:
            self.assertIn(str(first), record.getMessage())
        self.assertIn("저장 실패", logs.output[1])

    def test_enqueue_failure_preserves_completed_and_deleted_versions(self):
        completed = self._version("a.md", "processing_failed")
        deleted = self._version("b.md", "processing_failed")

        def fail_after_state_change(settings, version_id):
            if version_id == completed:
                self.db.execute("UPDATE document_versions SET status = 'ready' WHERE document_version_id = %s",
                                (version_id,))
            else:
                self.db.execute("DELETE FROM document_versions WHERE document_version_id = %s", (version_id,))
            raise RuntimeError("등록 실패")

        self.processed.side_effect = fail_after_state_change
        with self.assertLogs("backend.app.services.document_service", "ERROR"):
            self._retry()
        self.assertEqual(self._processed_ids(), [completed, deleted])
        self.assertEqual(self._row(completed), {"status": "ready", "error_code": None})
        self.assertIsNone(self._row(deleted))
