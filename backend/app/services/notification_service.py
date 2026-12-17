from uuid import UUID

from fastapi import HTTPException

from ..models.notification import NotificationCreate
from .device_service import require_owned_device
from .document_service import get_owned_document


# 관련 항목이 모두 삭제된 알림은 삭제 정리 연동 전까지 노출하지 않는다.
HAS_RELATED_DOCUMENTS = "EXISTS (SELECT 1 FROM notification_items i WHERE i.notification_id = n.notification_id)"


def create_notification(db, user_id: int, body: NotificationCreate) -> UUID | None:
    """알림과 항목을 함께 저장한다. 빈 결과나 재전송이면 None을 반환한다."""
    if not body.related_documents:
        return None

    source_version_id = body.source_document_version_id
    version_ids = {source_version_id}
    version_ids.update(item.related_document_version_id for item in body.related_documents)

    with db.transaction():
        versions = db.execute("""
            SELECT document_version_id, document_id FROM document_versions
            WHERE document_version_id = ANY(%s)
            """, (list(version_ids),)).fetchall()
        if len(versions) != len(version_ids):
            raise HTTPException(404, "문서 버전을 찾을 수 없습니다.")

        for document_id in {row["document_id"] for row in versions}:
            get_owned_document(db, user_id, document_id)
        if body.source_device_id is not None:
            require_owned_device(db, user_id, body.source_device_id)

        notification = db.execute("""
            INSERT INTO notifications (user_id, source_document_version_id, source_device_id, title, bubble_message)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (source_document_version_id) DO NOTHING
            RETURNING notification_id
            """, (user_id, source_version_id, body.source_device_id, body.title, body.bubble_message)).fetchone()
        if notification is None:
            return None

        notification_id = notification["notification_id"]
        with db.cursor() as cursor:
            cursor.executemany("""
                INSERT INTO notification_items
                    (notification_id, related_document_version_id, relationship_type, connection_reason,
                     source_excerpt, related_excerpt)
                VALUES (%s, %s, %s::public.relationship_type_enum, %s, %s, %s)
                ON CONFLICT (notification_id, related_document_version_id) DO NOTHING
                """, [
                (notification_id, item.related_document_version_id, item.relationship_type.value,
                 item.connection_reason, item.source_excerpt, item.related_excerpt)
                for item in body.related_documents
            ])
        return notification_id


def list_notifications(db, user_id: int, limit: int, offset: int, unread_only: bool) -> dict:
    # 목록과 집계를 한 쿼리에서 읽어 그 사이의 저장·읽음 변경으로 숫자가 어긋나지 않게 한다.
    rows = db.execute(f"""
        WITH visible AS (
            SELECT n.notification_id, n.source_device_id, n.created_at, n.is_read
            FROM notifications n
            WHERE n.user_id = %s AND {HAS_RELATED_DOCUMENTS}
        ), counts AS (
            SELECT COUNT(*) AS total_count, COUNT(*) FILTER (WHERE NOT is_read) AS unread_count
            FROM visible
        ), page AS (
            SELECT * FROM visible WHERE NOT %s OR NOT is_read
            ORDER BY created_at DESC, notification_id DESC
            LIMIT %s OFFSET %s
        )
        SELECT counts.total_count, counts.unread_count,
            page.notification_id, page.source_device_id, page.created_at, page.is_read, n.title, n.bubble_message,
            (SELECT COUNT(*) FROM notification_items i
             WHERE i.notification_id = page.notification_id) AS related_document_count
        FROM counts LEFT JOIN page ON TRUE
        LEFT JOIN notifications n ON n.notification_id = page.notification_id
        ORDER BY page.created_at DESC, page.notification_id DESC
        """, (user_id, unread_only, limit, offset)).fetchall()

    return {
        "notifications": [row for row in rows if row["notification_id"] is not None],
        "total_count": rows[0]["total_count"],
        "unread_count": rows[0]["unread_count"],
    }


def get_notification(db, user_id: int, notification_id: UUID) -> dict:
    rows = db.execute("""
        SELECT n.notification_id, reporting_device.device_id AS source_device_id,
            n.created_at, n.is_read, n.title, n.bubble_message,
            related_folder.user_id = n.user_id AS owns_related,
            jsonb_build_object(
                'document_id', source_document.document_id,
                'file_name', source_document.file_name, 'version', source_version.version_no
            ) AS source_document,
            jsonb_build_object(
                'document_id', related_document.document_id,
                'file_name', related_document.file_name, 'version', related_version.version_no,
                'relationship_type', item.relationship_type,
                'connection_reason', item.connection_reason,
                'source_excerpt', item.source_excerpt,
                'related_excerpt', item.related_excerpt
            ) AS related_document
        FROM notifications n
        LEFT JOIN devices reporting_device
            ON reporting_device.device_id = n.source_device_id AND reporting_device.user_id = n.user_id
        JOIN document_versions source_version ON source_version.document_version_id = n.source_document_version_id
        JOIN documents source_document ON source_document.document_id = source_version.document_id
        JOIN folders source_folder ON source_folder.folder_id = source_document.folder_id
        JOIN notification_items item ON item.notification_id = n.notification_id
        JOIN document_versions related_version ON related_version.document_version_id = item.related_document_version_id
        JOIN documents related_document ON related_document.document_id = related_version.document_id
        JOIN folders related_folder ON related_folder.folder_id = related_document.folder_id
        WHERE n.user_id = %s AND n.notification_id = %s AND source_folder.user_id = n.user_id
        ORDER BY item.notification_item_id
        """, (user_id, notification_id)).fetchall()
    # 다른 회원의 문서가 하나라도 섞이면 알림의 제목과 연결 이유까지 함께 숨긴다.
    if not rows or not all(row["owns_related"] for row in rows):
        raise HTTPException(404, "알림을 찾을 수 없습니다.")
    notification = rows[0].copy()
    notification.pop("owns_related")
    notification.pop("related_document")
    notification["related_documents"] = [row["related_document"] for row in rows]

    documents = [notification["source_document"], *notification["related_documents"]]
    # JSONB의 문서 ID는 문자열이므로 위치 쿼리의 UUID와 같은 타입으로 맞춘다.
    locations = {UUID(doc["document_id"]): [] for doc in documents}
    for location in db.execute("""
        SELECT l.document_id, d.device_id, d.device_name, l.local_path, l.version_no AS version
        FROM document_locations l
        JOIN devices d ON d.device_id = l.device_id
        JOIN documents doc ON doc.document_id = l.document_id
        JOIN folders f ON f.folder_id = doc.folder_id
        WHERE l.document_id = ANY(%s) AND f.user_id = %s AND d.user_id = %s
        ORDER BY d.device_name ASC, d.device_id ASC
        """, (list(locations), user_id, user_id)):
        locations[location.pop("document_id")].append(location)
    for doc in documents:
        doc["locations"] = locations[UUID(doc["document_id"])]
    return notification


def delete_notification(db, user_id: int, notification_id: UUID) -> None:
    result = db.execute("""
        DELETE FROM notifications
        WHERE user_id = %s AND notification_id = %s
        """, (user_id, notification_id))
    if result.rowcount == 0:
        raise HTTPException(404, "알림을 찾을 수 없습니다.")


def mark_notification_read(db, user_id: int, notification_id: UUID) -> dict:
    notification = db.execute(f"""
        UPDATE notifications n SET is_read = TRUE
        WHERE n.user_id = %s AND n.notification_id = %s AND {HAS_RELATED_DOCUMENTS}
        RETURNING n.notification_id, n.is_read
        """, (user_id, notification_id)).fetchone()
    if notification is None:
        raise HTTPException(404, "알림을 찾을 수 없습니다.")
    return notification
