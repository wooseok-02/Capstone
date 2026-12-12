from contextlib import contextmanager
from unittest.mock import patch

from backend.app.config import Settings
from backend.app.core import ai_client
from backend.app.services import document_service
from test_notification_service import NotificationDatabaseFixture, mock_ai_result


class ProcessVersionTest(NotificationDatabaseFixture):
    """AI가 청크를 직접 저장한 뒤 백엔드가 청크 수를 확인하고 알림을 저장하는 흐름이다."""

    def setUp(self):
        super().setUp()
        self.settings = Settings(
            database_url="", jwt_secret="process-test-secret-with-more-than-32-bytes",
            ai_process_url="https://ai.example.com/upload", ai_modal_key="test-key", ai_modal_secret="test-secret",
        )
        self.device_id = self._create_device(self.user_id)
        self.db.execute("""
            UPDATE document_versions SET status = 'processing' WHERE document_version_id = %s
            """, (self.source_version,))
        version = self.db.execute("""
            SELECT document_id, version_no FROM document_versions WHERE document_version_id = %s
            """, (self.source_version,)).fetchone()
        self.db.execute("""
            INSERT INTO document_locations (document_id, device_id, local_path, version_no, sha256)
            VALUES (%s, %s, 'C:/notes/운영체제 정리.md', %s, %s)
            """, (version["document_id"], self.device_id, version["version_no"], "a" * 64))
        self.enterContext(patch("backend.app.services.document_service.connect", self._connect))
        self.enterContext(patch("backend.app.services.document_service.storage.presign_get",
                                return_value="https://r2.example.com/file?sig=1"))
        self.process = self.enterContext(patch("backend.app.services.document_service.ai_client.process_document"))

    @contextmanager
    def _connect(self, settings):
        with self.db.transaction():
            yield self.db

    def _save_chunks(self, count):
        # AI 서버가 직접 저장한 청크를 흉내 낸다.
        for index in range(count):
            self.db.execute("""
                INSERT INTO chunks (document_version_id, user_id, chunk_index, chunk_text, embedding)
                VALUES (%s, %s, %s, '청크', '[0.1,0.2,0.3]')
                """, (self.source_version, self.user_id, index))

    def _version(self):
        return self.db.execute("""
            SELECT status, error_code, processed_at FROM document_versions WHERE document_version_id = %s
            """, (self.source_version,)).fetchone()

    def test_marks_ready_and_stores_notification_from_ai(self):
        self._save_chunks(2)
        notification = mock_ai_result(self.related_version)
        notification["related_documents"][0]["relationship_type"] = "similar"
        self.process.return_value = ai_client.ProcessResult(2, notification)

        document_service.run_processing(self.settings, self.source_version)

        args = self.process.call_args.args
        self.assertEqual(args[1:], (self.user_id, str(self.source_version), "https://r2.example.com/file?sig=1"))
        version = self._version()
        self.assertEqual(version["status"], "ready")
        self.assertIsNone(version["error_code"])
        self.assertIsNotNone(version["processed_at"])
        [stored] = self._notifications()
        self.assertEqual(stored["source_document_version_id"], self.source_version)
        self.assertEqual(stored["source_device_id"], self.device_id)
        self.assertEqual(stored["title"], notification["title"])
        [item] = self._items(stored["notification_id"])
        self.assertEqual(item["related_document_version_id"], self.related_version)

    def test_marks_ready_without_notification(self):
        self._save_chunks(1)
        self.process.return_value = ai_client.ProcessResult(1, None)

        document_service.run_processing(self.settings, self.source_version)

        self.assertEqual(self._version()["status"], "ready")
        self.assertEqual(self._notifications(), [])

    def test_fails_when_saved_chunk_count_differs(self):
        self._save_chunks(1)
        self.process.return_value = ai_client.ProcessResult(3, mock_ai_result(self.related_version))

        document_service.run_processing(self.settings, self.source_version)

        version = self._version()
        self.assertEqual(version["status"], "processing_failed")
        self.assertEqual(version["error_code"], "CHUNK_COUNT_MISMATCH")
        self.assertEqual(self._notifications(), [])

    def test_records_ai_error_code(self):
        self.process.side_effect = ai_client.AIError("DB_SAVE_FAILED")

        document_service.run_processing(self.settings, self.source_version)

        version = self._version()
        self.assertEqual(version["status"], "processing_failed")
        self.assertEqual(version["error_code"], "DB_SAVE_FAILED")

    def test_invalid_notification_keeps_document_ready(self):
        self._save_chunks(1)
        self.process.return_value = ai_client.ProcessResult(1, {"title": "", "related_documents": []})

        with self.assertLogs("backend.app.services.document_service", "WARNING"):
            document_service.run_processing(self.settings, self.source_version)

        self.assertEqual(self._version()["status"], "ready")
        self.assertEqual(self._notifications(), [])

    def test_skips_version_that_is_not_processing(self):
        self.db.execute("""
            UPDATE document_versions SET status = 'ready' WHERE document_version_id = %s
            """, (self.source_version,))

        document_service.run_processing(self.settings, self.source_version)

        self.process.assert_not_called()
