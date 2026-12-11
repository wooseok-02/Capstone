# 사용자에게 줄 최종 후보 선별 로직 구현
import os
import math

from dotenv import load_dotenv

from schema.similarity import SearchResult, CandidatePair

load_dotenv()


def get_similarity_threshold() -> float:
    threshold = float(
        os.getenv("SIMILARITY_THRESHOLD", "0.985")
    )

    if not math.isfinite(threshold) or not -1 <= threshold <= 1:
        raise ValueError(
            "SIMILARITY_THRESHOLD must be between -1 and 1."
        )

    return threshold


def select_candidate(
    search_result: SearchResult,
) -> CandidatePair | None:

    if not search_result.candidates:
        return None

    candidate = search_result.candidates[0]
    threshold = get_similarity_threshold()

    if candidate.similarity_score >= threshold:
        return candidate

    return None