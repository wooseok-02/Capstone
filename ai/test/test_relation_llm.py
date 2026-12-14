# 실제 LLM 관계 판별 테스트
import os
from types import SimpleNamespace

import pytest
from dotenv import load_dotenv

from schema.relation import RelationshipType
from service.relation_analysis import analyze_relation
from service.notification import build_notification

load_dotenv()


pytestmark = pytest.mark.skipif(
    os.getenv("RUN_LLM_TESTS") != "1",
    reason="External API test is disabled.",
)


TEST_CASES = [
    (
        "duplicate",
        "물리계층은 실제 매체를 통한 비트 전송을 담당한다.",
        "물리계층은 물리적인 매체를 통해 비트를 전송한다.",
        RelationshipType.DUPLICATE,
    ),
    (
        "similar",
        "RAG는 외부 문서를 검색하여 답변을 생성한다.",
        "임베딩 모델의 선택은 벡터 검색 성능에 영향을 준다.",
        RelationshipType.SIMILAR,
    ),
    (
        "conflict",
        "동일한 운영 API의 제한 시간은 30초로 고정되어 있다.",
        "동일한 운영 API의 제한 시간은 10초로 고정되어 있다.",
        RelationshipType.CONFLICT,
    ),
    (
        "unrelated",
        "물리계층은 전기신호를 통해 비트를 전송한다.",
        "파일을 디렉터리 트리 구조에 따라 저장한다.",
        RelationshipType.UNRELATED,
    ),
]


@pytest.mark.parametrize(
    "name,source,related,expected",
    TEST_CASES,
    ids=[case[0] for case in TEST_CASES],
)
def test_real_llm_relation(
    name,
    source,
    related,
    expected,
    monkeypatch,
):
    import json

    from unittest.mock import Mock
    from uuid import UUID

    import service.relation_analysis as relation_service

    candidate = SimpleNamespace(
        source=SimpleNamespace(
            chunk_text=source,
        ),
        related=SimpleNamespace(
            chunk_text=related,
            document_version_id=UUID(
                "bb7686c6-0e00-4b32-b488-dabd4155ec09"
            ),
        ),
    )

    # 실제 모델을 호출하면서 호출 횟수만 기록
    real_model = relation_service.get_relation_model()

    tracked_model = Mock(wraps=real_model)

    monkeypatch.setattr(
        relation_service,
        "get_relation_model",
        lambda: tracked_model,
    )

    result = analyze_relation(candidate)

    assert result is not None

    print(f"\nCase: {name}")
    print(f"Expected: {expected.value}")
    print(f"Actual: {result.relationship_type.value}")
    print(f"Reason: {result.reason}")
    print(f"LLM invoke count: {tracked_model.invoke.call_count}")

    print("\n[LLM Structured Output]")
    print(result.model_dump_json(indent=2))

    assert result.relationship_type == expected

    notification = build_notification(
        candidate,
        result,
    )

    print("\n[Final Notification]")
    print(
        json.dumps(
            {"notification": notification},
            ensure_ascii=False,
            indent=2,
            default=str,
        )
    )

    if expected == RelationshipType.UNRELATED:
        assert result.notification_content is None
        assert notification is None

        return

    assert result.notification_content is not None
    assert notification is not None
    assert notification["title"].strip()
    assert notification["bubble_message"].strip()
    # 제목과 말풍선의 일관성 검증
    title = notification["title"]
    bubble_message = notification["bubble_message"]

    assert title in bubble_message

    # 의미 없는 일반 제목 검증
    generic_titles = {
        "중복된 내용 발견",
        "유사한 기록 발견",
        "충돌하는 기록 발견",
        "관련 기록 발견",
        "기존 기록을 발견했어요",
    }

    assert title.strip() not in generic_titles

    related_document = notification["related_documents"][0]

    assert related_document["relationship_type"] == expected.value

    assert related_document["source_excerpt"].strip()
    assert related_document["related_excerpt"].strip()

    assert related_document["source_excerpt"] in source
    assert related_document["related_excerpt"] in related

    print("\n[Evidence Extraction]")
    print(
        "Source excerpt valid:",
        bool(result.notification_content.source_excerpt.strip())
        and result.notification_content.source_excerpt in source,
    )
    print(
        "Related excerpt valid:",
        bool(result.notification_content.related_excerpt.strip())
        and result.notification_content.related_excerpt in related,
    )