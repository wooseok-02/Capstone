from contextlib import contextmanager
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app.config import Settings, get_settings
from backend.app.core.security import ACCESS_AUDIENCE, encode_token
from backend.app.main import app
from backend.app.models.notification import RelatedDocumentResult
from backend.app.services.folder_service import disconnect_folder
from backend.app.services.notification_service import create_notification
from test_notification_service import NotificationDatabaseFixture


NOTIFICATIONS = "/api/v1/notifications"


class NotificationApiTest(NotificationDatabaseFixture):
    def setUp(self):
        super().setUp()
        self.settings = Settings(database_url="", jwt_secret="notification-test-secret-with-more-than-32-bytes")
        self.enterContext(patch.dict(app.dependency_overrides, {get_settings: lambda: self.settings}))
        self.enterContext(patch("backend.app.core.auth.connect", self._connect))
        self.enterContext(patch("backend.app.routers.notifications.connect", self._connect))
        self.client = self.enterContext(TestClient(app))
        self.headers = self._auth_headers(self.user_id)

    @contextmanager
    def _connect(self, settings):
        # HTTP 라우터와 인증 의존성은 실제 SQL을 실행하고, 테스트 종료 시 함께 롤백한다.
        with self.db.transaction():
            yield self.db

    def _auth_headers(self, user_id):
        session = self.db.execute("""
            INSERT INTO refresh_token (user_id, token_hash, expires_at)
            VALUES (%s, %s, CURRENT_TIMESTAMP + INTERVAL '1 hour') RETURNING id
            """, (user_id, uuid4().hex * 2)).fetchone()
        token = encode_token(self.settings, ACCESS_AUDIENCE, 600, {"sub": str(user_id), "sid": str(session["id"])})
        return {"Authorization": f"Bearer {token}"}

    def _save(self, **overrides):
        return create_notification(self.db, self.user_id, self._sample_result(**overrides))

    def _detail(self, notification_id):
        response = self.client.get(f"{NOTIFICATIONS}/{notification_id}", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def _list(self, **params):
        response = self.client.get(NOTIFICATIONS, headers=self.headers, params=params)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        return response.json()

    def test_lists_only_current_users_notifications_and_counts(self):
        own_id = self._save()
        other_user = self._create_user()
        other_folder = self._create_folder(other_user)
        other_source = self._create_version(other_folder, "다른 회원의 원본.md")
        other_related = self._create_version(other_folder, "다른 회원의 관련 문서.md")
        create_notification(self.db, other_user, self._sample_result(
            source_document_version_id=other_source,
            related_documents=[RelatedDocumentResult(
                related_document_version_id=other_related, relationship_type="similar", connection_reason="관련 내용",
                source_excerpt="다른 회원의 기준 문서 구절", related_excerpt="다른 회원의 관련 문서 구절",
            )],
        ))

        data = self._list()
        self.assertEqual(set(data), {"notifications", "total_count", "unread_count"})
        self.assertEqual((data["total_count"], data["unread_count"]), (1, 1))
        [item] = data["notifications"]
        self.assertEqual(set(item), {
            "notification_id", "title", "bubble_message", "source_device_id", "created_at", "is_read",
            "related_document_count",
        })
        self.assertEqual(item["notification_id"], str(own_id))
        self.assertEqual(item["related_document_count"], 1)
        self.assertFalse(item["is_read"])
        self.assertIsNone(item["source_device_id"])
        self.assertNotIn("locations", item)

    def test_list_and_detail_return_saved_llm_text_after_source_document_rename(self):
        notification_id = self._save()
        self.db.execute("""
            UPDATE documents SET file_name = %s
            WHERE document_id = (SELECT document_id FROM document_versions WHERE document_version_id = %s)
            """, ("이름을 바꾼 기록.md", self.source_version))

        [summary] = self._list()["notifications"]
        response = self.client.get(f"{NOTIFICATIONS}/{notification_id}", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        detail = response.json()
        for data in (summary, detail):
            self.assertEqual(data["title"], "운영체제 학습 기록")
            self.assertEqual(data["bubble_message"], "이전에 공부한 스케줄링 자료가 있어요.")
        self.assertEqual(detail["source_document"]["file_name"], "이름을 바꾼 기록.md")

    def test_list_and_detail_return_null_for_legacy_llm_fields(self):
        notification = self.db.execute("""
            INSERT INTO notifications (user_id, source_document_version_id)
            VALUES (%s, %s) RETURNING notification_id
            """, (self.user_id, self.source_version)).fetchone()
        notification_id = notification["notification_id"]
        self.db.execute("""
            INSERT INTO notification_items (notification_id, related_document_version_id, connection_reason)
            VALUES (%s, %s, %s)
            """, (notification_id, self.related_version, "기존 연결 이유"))

        [summary] = self._list()["notifications"]
        response = self.client.get(f"{NOTIFICATIONS}/{notification_id}", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        detail = response.json()
        for data in (summary, detail):
            self.assertIsNone(data["title"])
            self.assertIsNone(data["bubble_message"])
        [related] = detail["related_documents"]
        self.assertEqual(related["connection_reason"], "기존 연결 이유")
        self.assertIsNone(related["source_excerpt"])
        self.assertIsNone(related["related_excerpt"])
        self.assertIsNone(related["relationship_type"])

    def test_detail_returns_versioned_documents_without_marking_read(self):
        related_version = self._create_version(self.folder_id, "과제 개정판.md", version_no=3)
        notification_id = self._save(related_documents=[RelatedDocumentResult(
            related_document_version_id=related_version, relationship_type="similar",
            connection_reason="같은 주제를 설명해요.",
            source_excerpt="기준 문서의 문장", related_excerpt="관련 문서의 문장",
        )])
        response = self.client.get(f"{NOTIFICATIONS}/{notification_id}", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(set(data), {
            "notification_id", "title", "bubble_message", "source_device_id", "created_at", "is_read",
            "source_document", "related_documents",
        })
        self.assertEqual(set(data["source_document"]), {"document_id", "file_name", "version", "locations"})
        self.assertEqual(data["source_document"]["locations"], [])
        self.assertEqual(data["source_document"]["file_name"], "운영체제 정리.md")
        self.assertEqual(data["source_document"]["version"], 1)
        [related] = data["related_documents"]
        self.assertEqual(set(related), {
            "document_id", "file_name", "version", "connection_reason", "source_excerpt", "related_excerpt",
            "relationship_type", "locations",
        })
        self.assertEqual(related["locations"], [])
        related_document_id = self.db.execute(
            "SELECT document_id FROM document_versions WHERE document_version_id = %s", (related_version,),
        ).fetchone()["document_id"]
        self.assertEqual(related["document_id"], str(related_document_id))
        self.assertEqual(related["file_name"], "과제 개정판.md")
        self.assertEqual(related["version"], 3)
        self.assertEqual(related["relationship_type"], "similar")
        self.assertEqual(related["connection_reason"], "같은 주제를 설명해요.")
        self.assertEqual(related["source_excerpt"], "기준 문서의 문장")
        self.assertEqual(related["related_excerpt"], "관련 문서의 문장")
        self.assertFalse(data["is_read"])
        self.assertFalse(self._notifications()[0]["is_read"])

    def test_detail_maps_multiple_locations_in_device_name_and_id_order(self):
        laptop = self._create_device(self.user_id, "Laptop")
        desktops = sorted(self._create_device(self.user_id, "PC") for _ in range(2))
        notification_id = self._save(source_device_id=laptop)
        for device in reversed(desktops):
            self._add_location(self.related_version, device, "D:/related.md", 1)
        self._add_location(self.related_version, laptop, "C:/related.md")
        self._add_location(self.source_version, laptop, "C:/source.md", 2)
        self._add_location(self.source_version, desktops[0], "D:/source.md", 1)

        detail = self._detail(notification_id)
        self.assertEqual(detail["source_device_id"], str(laptop))
        source = detail["source_document"]
        self.assertEqual(source["version"], 1)
        self.assertEqual(source["locations"], [
            {"device_id": str(laptop), "device_name": "Laptop", "local_path": "C:/source.md", "version": 2},
            {"device_id": str(desktops[0]), "device_name": "PC", "local_path": "D:/source.md", "version": 1},
        ])
        [related] = detail["related_documents"]
        self.assertEqual(related["locations"], [
            {"device_id": str(laptop), "device_name": "Laptop", "local_path": "C:/related.md", "version": None},
            *[{"device_id": str(device), "device_name": "PC", "local_path": "D:/related.md", "version": 1}
              for device in desktops],
        ])
        self.assertFalse(self._notifications()[0]["is_read"])

    def test_detail_reflects_location_changes_and_folder_disconnect(self):
        notification_id = self._save()
        device = self._create_device(self.user_id)
        self.assertEqual(self._detail(notification_id)["source_document"]["locations"], [])
        self._add_location(self.source_version, device, "C:/source.md", 1)
        self._add_location(self.related_version, device, "C:/related.md", 1)
        self.assertEqual(len(self._detail(notification_id)["source_document"]["locations"]), 1)
        self.db.execute("UPDATE devices SET device_name = '새 이름' WHERE device_id = %s", (device,))
        [related] = self._detail(notification_id)["related_documents"]
        self.assertEqual(related["locations"][0]["device_name"], "새 이름")

        disconnect_folder(self.db, self.user_id, self.folder_id)
        detail = self._detail(notification_id)
        self.assertEqual(detail["source_document"]["locations"], [])
        self.assertEqual(detail["related_documents"][0]["locations"], [])

    def test_detail_excludes_foreign_device_locations(self):
        own = self._create_device(self.user_id)
        foreign = self._create_device(self._create_user(), "비공개 PC")
        notification_id = self._save()
        self.db.execute("UPDATE notifications SET source_device_id = %s WHERE notification_id = %s",
                        (foreign, notification_id))
        self._add_location(self.source_version, own, "C:/mine.md", 1)
        self._add_location(self.source_version, foreign, "D:/private.md", 1)
        self._add_location(self.related_version, foreign, "D:/secret.md", 1)
        detail = self._detail(notification_id)
        self.assertIsNone(detail["source_device_id"])
        [location] = detail["source_document"]["locations"]
        self.assertEqual(location["device_id"], str(own))
        self.assertEqual(detail["related_documents"][0]["locations"], [])
        self.assertNotIn("비공개 PC", str(detail))
        self.assertNotIn("D:/", str(detail))

    def test_detail_rejects_foreign_source_or_one_foreign_related_document(self):
        foreign_folder = self._create_folder(self._create_user())
        foreign = self._create_version(foreign_folder, "비공개.md")
        self._add_location(foreign, self._create_device(self.user_id), "C:/private.md", 1)
        notification_id = self._save()
        path = f"{NOTIFICATIONS}/{notification_id}"
        self.db.execute("""
            INSERT INTO notification_items (notification_id, related_document_version_id, connection_reason)
            VALUES (%s, %s, '비공개 이유')
            """, (notification_id, foreign))
        response = self.client.get(path, headers=self.headers)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {"detail": "알림을 찾을 수 없습니다."})

        self.db.execute("DELETE FROM notification_items WHERE related_document_version_id = %s", (foreign,))
        self.db.execute("UPDATE notifications SET source_document_version_id = %s WHERE notification_id = %s",
                        (foreign, notification_id))
        response = self.client.get(path, headers=self.headers)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {"detail": "알림을 찾을 수 없습니다."})

    def test_detail_returns_all_three_relationship_types_per_document(self):
        item = self._sample_result().related_documents[0].model_dump(mode="json")
        related_documents = [
            {**item, "related_document_version_id": self._create_version(self.folder_id, file_name),
             "relationship_type": relationship_type}
            for file_name, relationship_type in (
                ("충돌.md", "conflict"), ("유사.md", "similar"), ("반복.md", "duplicate"),
            )
        ]
        notification_id = self._save(related_documents=related_documents)
        response = self.client.get(f"{NOTIFICATIONS}/{notification_id}", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            {row["file_name"]: row["relationship_type"] for row in response.json()["related_documents"]},
            {"충돌.md": "conflict", "유사.md": "similar", "반복.md": "duplicate"},
        )

    def test_blocks_access_without_login_and_other_users_detail_and_read(self):
        notification_id = self._save()
        path = f"{NOTIFICATIONS}/{notification_id}"
        other_headers = self._auth_headers(self._create_user())
        self.assertEqual(self.client.get(NOTIFICATIONS).status_code, 401)
        self.assertEqual(self.client.get(path).status_code, 401)
        self.assertEqual(self.client.get(path, headers=other_headers).status_code, 404)
        self.assertEqual(self.client.patch(f"{path}/read", headers=other_headers).status_code, 404)
        self.assertFalse(self._notifications()[0]["is_read"])

    def test_deletes_individually_and_updates_list_detail_and_counts(self):
        unread_id = self._save()
        read_id = self._save(source_document_version_id=self._create_version(self.folder_id, "두 번째.md"))
        read_path = f"{NOTIFICATIONS}/{read_id}"
        self.assertEqual(self.client.patch(f"{read_path}/read", headers=self.headers).status_code, 200)
        before = self._list()
        self.assertEqual((before["total_count"], before["unread_count"]), (2, 1))

        for target, remaining in [(read_id, [str(unread_id)]), (unread_id, [])]:
            path = f"{NOTIFICATIONS}/{target}"
            response = self.client.delete(path, headers=self.headers)
            self.assertEqual(response.status_code, 204, response.text)
            self.assertEqual(response.content, b"")
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            self.assertEqual(self.client.get(path, headers=self.headers).status_code, 404)
            self.assertEqual(self.client.delete(path, headers=self.headers).status_code, 404)
            data = self._list()
            self.assertEqual([item["notification_id"] for item in data["notifications"]], remaining)
            self.assertEqual((data["total_count"], data["unread_count"]), (len(remaining), len(remaining)))

    def test_delete_rejects_missing_auth_other_owner_missing_id_and_invalid_uuid(self):
        notification_id = self._save()
        path = f"{NOTIFICATIONS}/{notification_id}"
        other_headers = self._auth_headers(self._create_user())
        self.assertEqual(self.client.delete(path).status_code, 401)
        self.assertEqual(self.client.delete(path, headers=other_headers).status_code, 404)
        self.assertEqual(self.client.delete(f"{NOTIFICATIONS}/{uuid4()}", headers=self.headers).status_code, 404)
        self.assertEqual(self.client.delete(f"{NOTIFICATIONS}/invalid", headers=self.headers).status_code, 422)
        self.assertEqual(self.client.get(path, headers=self.headers).status_code, 200)

    def test_openapi_list_query_parameters_do_not_include_device_id(self):
        parameters = app.openapi()["paths"][NOTIFICATIONS]["get"]["parameters"]
        self.assertEqual({parameter["name"] for parameter in parameters}, {"limit", "offset", "unread_only"})

    def test_read_is_idempotent_and_unread_filter_does_not_change_total(self):
        first_id = self._save()
        second_version = self._create_version(self.folder_id, "후속 기록.md")
        second_id = self._save(source_document_version_id=second_version)
        path = f"{NOTIFICATIONS}/{first_id}/read"

        first = self.client.patch(path, headers=self.headers)
        second = self.client.patch(path, headers=self.headers)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertEqual(first.headers["Cache-Control"], "no-store")
        self.assertEqual(first.json(), second.json())
        self.assertEqual(first.json(), {"notification_id": str(first_id), "is_read": True})
        data = self._list(unread_only=True)
        self.assertEqual((data["total_count"], data["unread_count"]), (2, 1))
        self.assertEqual([item["notification_id"] for item in data["notifications"]], [str(second_id)])

    def test_lists_and_counts_notifications_from_all_reporting_devices(self):
        first_device = self._create_device(self.user_id)
        second_device = self._create_device(self.user_id)
        first_id = self._save(source_device_id=first_device)
        second_version = self._create_version(self.folder_id, "다른 PC 기록.md")
        second_id = self._save(source_document_version_id=second_version, source_device_id=second_device)
        no_device_version = self._create_version(self.folder_id, "기기를 모르는 기록.md")
        no_device_id = self._save(source_document_version_id=no_device_version)
        response = self.client.patch(f"{NOTIFICATIONS}/{second_id}/read", headers=self.headers)
        self.assertEqual(response.status_code, 200, response.text)

        data = self._list()
        self.assertEqual((data["total_count"], data["unread_count"]), (3, 2))
        reporting_devices = {item["notification_id"]: item["source_device_id"] for item in data["notifications"]}
        self.assertEqual(reporting_devices, {
            str(first_id): str(first_device), str(second_id): str(second_device), str(no_device_id): None,
        })
        unread = self._list(unread_only=True)
        self.assertEqual((unread["total_count"], unread["unread_count"]), (3, 2))
        self.assertEqual({item["notification_id"] for item in unread["notifications"]}, {
            str(first_id), str(no_device_id),
        })

    def test_pagination_uses_created_at_and_id_tiebreaker(self):
        first = self._save()
        second = self._save(source_document_version_id=self._create_version(self.folder_id, "같은 시각.md"))
        newest = self._save(source_document_version_id=self._create_version(self.folder_id, "가장 최근 문서.md"))
        self.db.execute("""
            UPDATE notifications SET created_at = CURRENT_TIMESTAMP + INTERVAL '1 second'
            WHERE notification_id = %s
            """, (newest,))
        expected = [newest, *sorted((first, second), reverse=True)]
        for offset, expected_id in enumerate(expected):
            data = self._list(limit=1, offset=offset)
            self.assertEqual((data["total_count"], data["unread_count"]), (3, 3))
            self.assertEqual([item["notification_id"] for item in data["notifications"]], [str(expected_id)])
        empty_page = self._list(limit=1, offset=3)
        self.assertEqual(empty_page["notifications"], [])
        self.assertEqual(empty_page["total_count"], 3)

    def test_hides_notification_when_all_related_documents_are_removed(self):
        notification_id = self._save()
        self.db.execute("DELETE FROM document_versions WHERE document_version_id = %s", (self.related_version,))

        data = self._list()
        self.assertEqual((data["notifications"], data["total_count"], data["unread_count"]), ([], 0, 0))
        path = f"{NOTIFICATIONS}/{notification_id}"
        self.assertEqual(self.client.get(path, headers=self.headers).status_code, 404)
        self.assertEqual(self.client.patch(f"{path}/read", headers=self.headers).status_code, 404)
        self.assertFalse(self._notifications()[0]["is_read"])
