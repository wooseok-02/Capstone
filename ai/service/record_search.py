import os

from langchain_core.documents import Document

from service.embedding.embedding import embed_documents

from repository.record_search_repository import (
    validate_scope,
    find_candidates,
)
from service.search_analysis import analyze_candidates
from schema.search import (
    SearchRequest,
    SearchCandidate,
    SearchAnalysisResult,
    SearchHit,
    SearchResponse,
)


CANDIDATE_LIMIT = 10
RESULT_LIMIT = 5


def get_search_threshold() -> float:
    value = float(
        os.getenv(
            "SEARCH_SIMILARITY_THRESHOLD",
            "0.985",
        )
    )

    if not -1.0 <= value <= 1.0:
        raise ValueError(
            "Invalid search similarity threshold"
        )

    return value


def build_search_results(
    candidates: list[SearchCandidate],
    analysis: SearchAnalysisResult,
) -> list[SearchHit]:

    judgments = {
        item.candidate_id: item
        for item in analysis.judgments
    }

    results = []

    # Repository가 이미 관련도순으로 반환하므로
    # 기존 순서를 유지합니다.
    for index, candidate in enumerate(
        candidates,
        start=1,
    ):
        judgment = judgments[index]

        if not judgment.is_relevant:
            continue

        results.append(
            SearchHit(
                document_id=candidate.document_id,
                version=candidate.version,
                evidence_text=candidate.evidence_text,
                recommendation_reason=(
                    judgment.recommendation_reason.strip()
                ),
            )
        )

        if len(results) >= RESULT_LIMIT:
            break

    return results


def run_record_search(
    request: SearchRequest,
) -> SearchResponse:

    debug = os.getenv("SEARCH_DEBUG", "0") == "1"
    threshold = get_search_threshold()

    if debug:
        print("\n========== Record Search ==========")
        print(f"Query: {request.query}")
        print(f"User ID: {request.user_id}")

    validate_scope(
        request.user_id,
        request.scope,
    )

    vectors = embed_documents([
        Document(page_content=request.query)
    ])

    if len(vectors) != 1:
        raise ValueError(
            "Invalid query embedding result"
        )

    candidates = find_candidates(
        user_id=request.user_id,
        query_vector=vectors[0],
        scope=request.scope,
        threshold=threshold,
        limit=CANDIDATE_LIMIT,
    )

    # 1차 관문: 유사도 검색 결과
    if debug:
        print("\n[1. Vector Search]")
        print(f"Threshold: {threshold}")
        print(f"Candidates: {len(candidates)}")

        for index, candidate in enumerate(candidates, start=1):
            print(f"\nCandidate {index}")
            print(candidate.model_dump_json(indent=2))

    if not candidates:
        if debug:
            print("\n[2. LLM Analysis]")
            print("Skipped: No candidates")
            print("\n[3. Final Result]")
            print("Returned documents: 0")

        return SearchResponse(results=[])

    analysis = analyze_candidates(
        request.query,
        candidates,
    )

    # 2차 관문: LLM 관련성 판단 결과
    if debug:
        print("\n[2. LLM Analysis]")
        print(analysis.model_dump_json(indent=2))

    results = build_search_results(
        candidates,
        analysis,
    )

    # 최종 검색 결과
    if debug:
        print("\n[3. Final Result]")
        print(f"Returned documents: {len(results)}")

    return SearchResponse(results=results)