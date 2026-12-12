import unittest
from unittest.mock import patch

import httpx

from backend.app.config import Settings
from backend.app.core import ai_client


VERSION_ID = "0e5c7a1b-4d2f-4b8e-9a3c-2f1e0d9c8b7a"


def response(status_code, body):
    request = httpx.Request("POST", "https://ai.example.com/upload")
    if isinstance(body, (dict, list)):
        return httpx.Response(status_code, json=body, request=request)
    return httpx.Response(status_code, text=body, request=request)


class ProcessDocumentTest(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(
            database_url="", jwt_secret="ai-client-test-secret-with-more-than-32-bytes",
            ai_process_url="https://ai.example.com/upload", ai_embed_url="https://ai.example.com/embed",
            ai_modal_key="test-key", ai_modal_secret="test-secret",
        )
        self.post = self.enterContext(patch("backend.app.core.ai_client.httpx.post"))

    def process(self):
        return ai_client.process_document(self.settings, 12, VERSION_ID, "https://r2.example.com/file?sig=1")

    def test_sends_upload_api_request_with_modal_proxy_auth(self):
        self.post.return_value = response(200, {
            "status": "success", "document_version_id": VERSION_ID, "chunk_count": 3, "notification": None,
        })

        result = self.process()

        self.assertEqual(result, ai_client.ProcessResult(3, None))
        args, kwargs = self.post.call_args
        self.assertEqual(args[0], "https://ai.example.com/upload")
        self.assertEqual(kwargs["json"], {
            "user_id": 12, "document_version_id": VERSION_ID, "file_url": "https://r2.example.com/file?sig=1",
        })
        self.assertEqual(kwargs["headers"], {"Modal-Key": "test-key", "Modal-Secret": "test-secret"})

    def test_returns_notification_as_is(self):
        notification = {"title": "제목", "bubble_message": "말풍선", "related_documents": []}
        self.post.return_value = response(200, {
            "status": "success", "document_version_id": VERSION_ID, "chunk_count": 1, "notification": notification,
        })

        self.assertEqual(self.process().notification, notification)

    def test_ignores_notification_that_is_not_an_object(self):
        self.post.return_value = response(200, {
            "status": "success", "document_version_id": VERSION_ID, "chunk_count": 1, "notification": "알림",
        })

        self.assertIsNone(self.process().notification)

    def test_uses_error_code_from_failed_500_response(self):
        self.post.return_value = response(500, {
            "status": "failed", "document_version_id": VERSION_ID, "error_code": "db_save_failed",
            "message": "청크 데이터 저장에 실패했습니다.", "notification": None,
        })

        with self.assertRaises(ai_client.AIError) as caught:
            self.process()
        self.assertEqual(caught.exception.code, "DB_SAVE_FAILED")

    def test_falls_back_to_http_status_when_error_body_is_not_usable(self):
        cases = [
            response(500, "Internal Server Error"),
            response(502, {"status": "failed", "error_code": "bad code!"}),
        ]
        for case, expected in zip(cases, ["AI_HTTP_500", "AI_HTTP_502"]):
            with self.subTest(expected=expected):
                self.post.return_value = case
                with self.assertRaises(ai_client.AIError) as caught:
                    self.process()
                self.assertEqual(caught.exception.code, expected)

    def test_rejects_unreachable_server(self):
        self.post.side_effect = httpx.ConnectError("connection refused")

        with self.assertRaises(ai_client.AIError) as caught:
            self.process()
        self.assertEqual(caught.exception.code, "AI_UNREACHABLE")

    def test_rejects_invalid_success_responses(self):
        base = {"status": "success", "document_version_id": VERSION_ID, "chunk_count": 1}
        cases = {
            "AI_VERSION_MISMATCH": base | {"document_version_id": "5d2e8c1a-2b7f-4f3a-9c61-1e0d3a4b5c6d"},
            "AI_PROCESSING_FAILED": base | {"status": "failed"},
            "AI_INVALID_RESPONSE": base | {"chunk_count": 0},
        }
        for expected, body in cases.items():
            with self.subTest(expected=expected):
                self.post.return_value = response(200, body)
                with self.assertRaises(ai_client.AIError) as caught:
                    self.process()
                self.assertEqual(caught.exception.code, expected)

    def test_rejects_non_integer_chunk_counts(self):
        for count in (True, "3", 1.5, None, ai_client.MAX_CHUNKS + 1):
            with self.subTest(count=count):
                self.post.return_value = response(200, {
                    "status": "success", "document_version_id": VERSION_ID, "chunk_count": count,
                })
                with self.assertRaises(ai_client.AIError):
                    self.process()


class EmbedQueryTest(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(
            database_url="", jwt_secret="ai-client-test-secret-with-more-than-32-bytes",
            ai_embed_url="https://ai.example.com/embed", ai_modal_key="test-key", ai_modal_secret="test-secret",
        )
        self.post = self.enterContext(patch("backend.app.core.ai_client.httpx.post"))

    def test_returns_pgvector_text(self):
        self.post.return_value = response(200, {"embedding": [0.5, -1, 2]})

        self.assertEqual(ai_client.embed_query(self.settings, "검색어"), "[0.5,-1.0,2.0]")

    def test_rejects_invalid_embeddings(self):
        # NaN은 표준 JSON이 아니지만 Python JSON 파서는 읽으므로 본문을 직접 쓴다.
        for embedding in ("[]", "[NaN]", "[true]", '"0.1"', "null"):
            with self.subTest(embedding=embedding):
                self.post.return_value = response(200, '{"embedding": %s}' % embedding)
                with self.assertRaises(ai_client.AIError):
                    ai_client.embed_query(self.settings, "검색어")


if __name__ == "__main__":
    unittest.main()
