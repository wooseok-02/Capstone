# 실제 LLM 관계 판별 테스트
import os
from types import SimpleNamespace

import pytest
from dotenv import load_dotenv

from schema.relation import RelationshipType
from service.relation_analysis import analyze_relation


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
):
    candidate = SimpleNamespace(
        source=SimpleNamespace(chunk_text=source),
        related=SimpleNamespace(chunk_text=related),
    )

    result = analyze_relation(candidate)

    print(f"\nCase: {name}")
    print(f"Expected: {expected.value}")
    print(f"Source: {source}")
    print(f"Related: {related}")

    assert result is not None, "LLM analysis failed"

    print(f"Actual: {result.relationship_type.value}")
    print(f"Reason: {result.reason}")

    assert result.relationship_type == expected