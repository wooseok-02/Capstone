import os
import unittest
from unittest.mock import Mock
from uuid import uuid4

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row
from pydantic import ValidationError

from backend.app.models.notification import NotificationCreate, RelatedDocumentResult
from backend.app.services.notification_service import create_notification, delete_notification, get_notification


def mock_ai_result(related_version):
    return {
        "title": "운영체제 학습 기록",
        "bubble_message": "이전에 공부한 스케줄링 자료가 있어요.",
        "related_documents": [{
            "related_document_version_id": str(related_version),
            "relationship_type": "similar",
            "connection_reason": "두 문서 모두 라운드 로빈을 설명합니다.",
            "source_excerpt": "프로세스에 일정한 시간 할당량을 부여한다.",
            "related_excerpt": "각 작업은 시간 할당량만큼 CPU를 사용한다.",
        }],
    }


class NotificationDatabaseFixture(unittest.TestCase):
    def setUp(self):
        test_database_url = os.getenv("NOTIFICATION_TEST_DATABASE_URL")
        if not test_database_url:
            self.skipTest("별도 테스트 DB의 NOTIFICATION_TEST_DATABASE_URL을 설정하세요.")
        self.db = self.enterContext(psycopg.connect(test_database_url, row_factory=dict_row, connect_timeout=5))
        self.enterContext(self.db.transaction(force_rollback=True))
        self.user_id = self._create_user()
        self.folder_id = self._create_folder(self.user_id)
        self.source_version = self._create_version(self.folder_id, "운영체제 정리.md")
        self.related_version = self._create_version(self.folder_id, "스케줄링 과제.md")

    def _create_user(self):
        return self.db.execute("""
            INSERT INTO users (provider, provider_user_id) VALUES ('GOOGLE', %s) RETURNING id
            """, (str(uuid4()),)).fetchone()["id"]

    def _create_folder(self, user_id):
        return self.db.execute("""
            INSERT INTO folders (user_id, folder_name) VALUES (%s, '알림 테스트') RETURNING folder_id
            """, (user_id,)).fetchone()["folder_id"]

    def _create_version(self, folder_id, name, version_no=1):
        document_id = self.db.execute("""
            INSERT INTO documents (folder_id, relative_path, file_name)
            VALUES (%s, %s, %s) RETURNING document_id
            """, (folder_id, name, name)).fetchone()["document_id"]
        return self.db.execute("""
            INSERT INTO document_versions (document_id, version_no, object_key, file_size, sha256, mime_type, status)
            VALUES (%s, %s, %s, 100, %s, 'text/markdown', 'ready') RETURNING document_version_id
            """, (document_id, version_no, f"test/{document_id}", "a" * 64)).fetchone()["document_version_id"]

    def _create_device(self, user_id, name="테스트 PC"):
        return self.db.execute("""
            INSERT INTO devices (user_id, device_name) VALUES (%s, %s) RETURNING device_id
            """, (user_id, name)).fetchone()["device_id"]

    def _add_location(self, version_id, device_id, path, version=None):
        self.db.execute("""
            INSERT INTO document_locations (document_id, device_id, local_path, version_no)
            SELECT document_id, %s, %s, %s FROM document_versions WHERE document_version_id = %s
            """, (device_id, path, version, version_id))

    def _sample_result(self, **overrides):
        body = {
            "source_document_version_id": self.source_version,
            **mock_ai_result(self.related_version),
        }
        return NotificationCreate(**(body | overrides))

    def _notifications(self):
        return self.db.execute("SELECT * FROM notifications WHERE user_id = %s", (self.user_id,)).fetchall()

    def _items(self, notification_id):
        return self.db.execute(
            "SELECT * FROM notification_items WHERE notification_id = %s", (notification_id,),
        ).fetchall()


class NotificationServiceTest(NotificationDatabaseFixture):
    def test_detail_queries_locations_once_for_one_or_many_related_documents(self):
        device = self._create_device(self.user_id)
        for count in (1, 5):
            with self.subTest(count=count):
                source = self._create_version(self.folder_id, f"기준-{count}.md")
                items = []
                for index in range(count):
                    name = f"자료-{count}-{index}.md"
                    version = self._create_version(self.folder_id, name)
                    self._add_location(version, device, f"D:/{name}", 1)
                    items.extend(mock_ai_result(version)["related_documents"])
                body = self._sample_result(source_document_version_id=source, related_documents=items)
                notification_id = create_notification(self.db, self.user_id, body)
                db = Mock(wraps=self.db)
                detail = get_notification(db, self.user_id, notification_id)
                self.assertEqual(db.execute.call_count, 2)
                self.assertEqual(detail["source_document"]["locations"], [])
                self.assertEqual(len(detail["related_documents"]), count)
                for doc in detail["related_documents"]:
                    [location] = doc["locations"]
                    self.assertEqual(location["local_path"], f'D:/{doc["file_name"]}')

    def test_delete_cascades_only_to_target_items_and_preserves_document_data(self):
        device_id = self._create_device(self.user_id)
        other_version = self._create_version(self.folder_id, "다른 기록.md")
        first = self._sample_result().related_documents[0]
        second = first.model_copy(update={"related_document_version_id": other_version})
        target = create_notification(self.db, self.user_id, self._sample_result(related_documents=[first, second]))
        other = create_notification(self.db, self.user_id, self._sample_result(source_document_version_id=other_version))
        other_items = self._items(other)
        self.assertEqual(len(self._items(target)), 2)
        self.assertEqual(len(other_items), 1)
        self.db.execute("""
            INSERT INTO chunks (document_version_id, user_id, chunk_index, chunk_text, embedding)
            VALUES (%s, %s, 0, '테스트 구절', '[0.1,0.2,0.3]')
            """, (self.source_version, self.user_id))
        self.db.execute("""
            INSERT INTO document_locations (document_id, device_id, local_path)
            SELECT document_id, %s, 'C:/notes/test.md' FROM document_versions WHERE document_version_id = %s
            """, (device_id, self.source_version))

        def document_data():
            return self.db.execute("""
                SELECT to_jsonb(f) AS folder, to_jsonb(d) AS document, to_jsonb(v) AS version,
                       to_jsonb(c) AS chunk, to_jsonb(l) AS location
                FROM folders f JOIN documents d USING (folder_id)
                JOIN document_versions v USING (document_id)
                LEFT JOIN chunks c USING (document_version_id)
                LEFT JOIN document_locations l USING (document_id)
                WHERE f.folder_id = %s ORDER BY v.document_version_id
                """, (self.folder_id,)).fetchall()

        before = document_data()
        self.assertEqual(len(before), 3)
        delete_notification(self.db, self.user_id, target)

        self.assertEqual([row["notification_id"] for row in self._notifications()], [other])
        self.assertEqual(self._items(target), [])
        self.assertEqual(self._items(other), other_items)
        self.assertEqual(document_data(), before)

    def test_saves_notification_with_multiple_related_documents_and_reporting_device(self):
        device_id = self._create_device(self.user_id)
        another_version = self._create_version(self.folder_id, "시험 노트.md")
        first_item = self._sample_result().related_documents[0]
        second_item = RelatedDocumentResult(
            related_document_version_id=another_version, relationship_type="conflict",
            connection_reason="문맥 교환을 다룹니다.",
            source_excerpt="CPU가 다음 프로세스에 제어권을 넘긴다.",
            related_excerpt="문맥 교환 시 프로세스의 상태를 저장한다.",
        )
        body = self._sample_result(source_device_id=device_id, related_documents=[first_item, second_item])

        notification_id = create_notification(self.db, self.user_id, body)

        [stored] = self._notifications()
        self.assertEqual(stored["notification_id"], notification_id)
        self.assertEqual(stored["source_document_version_id"], self.source_version)
        self.assertEqual(stored["source_device_id"], device_id)
        self.assertEqual(set(stored), {
            "notification_id", "user_id", "source_document_version_id", "source_device_id", "created_at", "is_read",
            "title", "bubble_message",
        })
        self.assertEqual(stored["title"], body.title)
        self.assertEqual(stored["bubble_message"], body.bubble_message)
        self.assertFalse(stored["is_read"])
        self.assertIsNotNone(stored["created_at"])
        items = {row["related_document_version_id"]: row for row in self._items(notification_id)}
        self.assertEqual(set(items), {self.related_version, another_version})
        stored_item = items[self.related_version]
        self.assertEqual(stored_item["relationship_type"], "similar")
        self.assertEqual(items[another_version]["relationship_type"], "conflict")
        self.assertEqual(stored_item["connection_reason"], first_item.connection_reason)
        self.assertEqual(stored_item["source_excerpt"], first_item.source_excerpt)
        self.assertEqual(stored_item["related_excerpt"], first_item.related_excerpt)
        self.assertEqual(items[another_version]["source_excerpt"], second_item.source_excerpt)
        self.assertEqual(items[another_version]["related_excerpt"], second_item.related_excerpt)
        self.assertEqual(set(stored_item), {
            "notification_item_id", "notification_id", "related_document_version_id", "connection_reason",
            "source_excerpt", "related_excerpt", "relationship_type",
        })

    def test_saves_one_notification_and_one_item(self):
        notification_id = create_notification(self.db, self.user_id, self._sample_result())
        [stored] = self._notifications()
        [item] = self._items(notification_id)
        self.assertEqual(stored["notification_id"], notification_id)
        self.assertEqual(item["related_document_version_id"], self.related_version)

    def test_database_enforces_relationship_type_enum(self):
        notification_id = create_notification(self.db, self.user_id, self._sample_result())
        stored = self.db.execute("""
            SELECT relationship_type, pg_typeof(relationship_type) = 'public.relationship_type_enum'::regtype AS enum_type
            FROM notification_items WHERE notification_id = %s
            """, (notification_id,)).fetchone()
        self.assertTrue(stored["enum_type"])
        self.assertEqual(stored["relationship_type"], "similar")

        with self.assertRaises(psycopg.errors.InvalidTextRepresentation), self.db.transaction():
            self.db.execute("""
                UPDATE notification_items SET relationship_type = 'unknown' WHERE notification_id = %s
                """, (notification_id,))
        self.assertEqual(self._items(notification_id)[0]["relationship_type"], "similar")

    def test_does_not_save_empty_results(self):
        self.assertIsNone(create_notification(self.db, self.user_id, self._sample_result(related_documents=[])))
        self.assertEqual(self._notifications(), [])

    def test_repeated_items_and_results_keep_the_original_notification(self):
        first_item = self._sample_result().related_documents[0]
        duplicate_item = first_item.model_copy(update={"source_excerpt": "중복 요청의 다른 근거"})
        body = self._sample_result(related_documents=[first_item, duplicate_item])
        notification_id = create_notification(self.db, self.user_id, body)
        self.db.execute("UPDATE notifications SET is_read = TRUE WHERE notification_id = %s",
                        (notification_id,))

        retry = self._sample_result(title="재시도에서 바뀐 제목", bubble_message="재시도에서 바뀐 문구")
        self.assertIsNone(create_notification(self.db, self.user_id, retry))
        [stored] = self._notifications()
        self.assertEqual(stored["notification_id"], notification_id)
        self.assertTrue(stored["is_read"])
        self.assertIsNone(stored["source_device_id"])
        self.assertEqual(stored["title"], body.title)
        self.assertEqual(stored["bubble_message"], body.bubble_message)
        [item] = self._items(notification_id)
        self.assertEqual(item["source_excerpt"], first_item.source_excerpt)

    def test_rejects_missing_and_other_users_document_versions(self):
        other_user_version = self._create_version(self._create_folder(self._create_user()), "다른 회원 문서.md")
        for version in (uuid4(), other_user_version):
            for body in (
                self._sample_result(source_document_version_id=version),
                self._sample_result(related_documents=[RelatedDocumentResult(
                    related_document_version_id=version, relationship_type="similar", connection_reason="연결 이유",
                    source_excerpt="기준 문서 구절", related_excerpt="관련 문서 구절",
                )]),
            ):
                with self.subTest(version=version, source=body.source_document_version_id):
                    with self.assertRaises(HTTPException) as error:
                        create_notification(self.db, self.user_id, body)
                    self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(self._notifications(), [])

    def test_rejects_another_users_device(self):
        device_id = self._create_device(self._create_user())
        with self.assertRaises(HTTPException) as error:
            create_notification(self.db, self.user_id, self._sample_result(source_device_id=device_id))
        self.assertEqual(error.exception.status_code, 404)
        self.assertEqual(self._notifications(), [])

    def test_rolls_back_notification_and_earlier_item_if_later_item_fails(self):
        self.db.execute("""
            ALTER TABLE notification_items ADD CONSTRAINT test_reject_reason
                CHECK (connection_reason <> '테스트 실패') NOT VALID
            """)
        another_version = self._create_version(self.folder_id, "시험 노트.md")
        body = self._sample_result(related_documents=[
            self._sample_result().related_documents[0],
            RelatedDocumentResult(
                related_document_version_id=another_version, relationship_type="conflict", connection_reason="테스트 실패",
                source_excerpt="기준 문서 구절", related_excerpt="관련 문서 구절",
            ),
        ])

        with self.assertRaises(psycopg.errors.CheckViolation):
            create_notification(self.db, self.user_id, body)

        self.assertEqual(self._notifications(), [])
        notification_id = create_notification(self.db, self.user_id, self._sample_result())
        [stored] = self._notifications()
        self.assertEqual(stored["notification_id"], notification_id)
        self.assertEqual(len(self._items(notification_id)), 1)

    def test_document_foreign_keys_remove_the_expected_rows(self):
        another_version = self._create_version(self.folder_id, "시험 노트.md")
        body = self._sample_result(related_documents=[
            self._sample_result().related_documents[0],
            RelatedDocumentResult(
                related_document_version_id=another_version, relationship_type="duplicate", connection_reason="연결 이유",
                source_excerpt="기준 문서 구절", related_excerpt="관련 문서 구절",
            ),
        ])
        notification_id = create_notification(self.db, self.user_id, body)

        self.db.execute("""
            DELETE FROM documents WHERE document_id = (
                SELECT document_id FROM document_versions WHERE document_version_id = %s
            )
            """, (self.related_version,))
        self.assertEqual(len(self._notifications()), 1)
        [remaining] = self._items(notification_id)
        self.assertEqual(remaining["related_document_version_id"], another_version)

        self.db.execute("""
            DELETE FROM documents WHERE document_id = (
                SELECT document_id FROM document_versions WHERE document_version_id = %s
            )
            """, (self.source_version,))
        self.assertEqual(self._notifications(), [])
        self.assertEqual(self._items(notification_id), [])


class NotificationModelTest(unittest.TestCase):
    def test_requires_valid_version_ids_and_a_non_blank_connection_reason(self):
        ai_result = mock_ai_result(uuid4())
        [item] = ai_result["related_documents"]
        for values in (
            item | {"related_document_version_id": "invalid"},
            item | {"connection_reason": "  "},
            {key: value for key, value in item.items() if key != "connection_reason"},
        ):
            with self.subTest(values=values), self.assertRaises(ValidationError):
                RelatedDocumentResult(**values)
        for values in (
            ai_result | {"source_document_version_id": "invalid"},
            ai_result | {"source_document_version_id": uuid4(), "source_device_id": "invalid"},
            ai_result,
        ):
            with self.subTest(values=values), self.assertRaises(ValidationError):
                NotificationCreate(**values)

    def test_trims_llm_text_and_rejects_empty_or_whitespace_values(self):
        body = {"source_document_version_id": uuid4(), **mock_ai_result(uuid4())}
        [item] = body["related_documents"]
        for field in ("title", "bubble_message"):
            for value in ("", " \t\n", None):
                with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                    NotificationCreate(**(body | {field: value}))
            self.assertEqual(getattr(NotificationCreate(**(body | {field: " 문구 "})), field), "문구")
        for field in ("connection_reason", "source_excerpt", "related_excerpt"):
            for value in ("", " \t\n"):
                with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                    RelatedDocumentResult(**(item | {field: value}))
            self.assertEqual(getattr(RelatedDocumentResult(**(item | {field: " 인용 "})), field), "인용")

    def test_requires_both_excerpts_for_each_related_document(self):
        body = {"source_document_version_id": uuid4(), **mock_ai_result(uuid4())}
        [item] = body["related_documents"]
        for field in ("source_excerpt", "related_excerpt"):
            missing = {key: value for key, value in item.items() if key != field}
            for invalid in (missing, item | {field: None}, item | {field: ""}, item | {field: " \t\n"}):
                with self.subTest(field=field, value=invalid.get(field, "<missing>")):
                    with self.assertRaises(ValidationError) as error:
                        NotificationCreate(**(body | {"related_documents": [item, invalid]}))
                    self.assertEqual(error.exception.errors()[0]["loc"], ("related_documents", 1, field))

    def test_requires_a_known_relationship_type_on_every_related_document(self):
        body = {"source_document_version_id": uuid4(), **mock_ai_result(uuid4())}
        [item] = body["related_documents"]
        missing = {key: value for key, value in item.items() if key != "relationship_type"}
        for invalid in (missing, item | {"relationship_type": None}, item | {"relationship_type": "unknown"},
                        item | {"relationship_type": "SIMILAR"}):
            with self.subTest(value=invalid.get("relationship_type", "<missing>")):
                with self.assertRaises(ValidationError) as error:
                    NotificationCreate(**(body | {"related_documents": [item, invalid]}))
                self.assertEqual(error.exception.errors()[0]["loc"], ("related_documents", 1, "relationship_type"))

    def test_distinguishes_valid_empty_result_from_invalid_responses(self):
        body = {"source_document_version_id": uuid4(), **mock_ai_result(uuid4())}
        empty = body | {"related_documents": []}
        self.assertEqual(NotificationCreate(**empty).related_documents, ())
        for field in ("title", "bubble_message", "related_documents"):
            invalid = {key: value for key, value in empty.items() if key != field}
            with self.subTest(field=field), self.assertRaises(ValidationError):
                NotificationCreate(**invalid)
        with self.assertRaises(ValidationError):
            NotificationCreate(**(empty | {"related_documents": None}))
