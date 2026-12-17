import os
from functools import lru_cache

from langchain_openai import ChatOpenAI

from prompt.search_prompt import build_search_prompt
from schema.search import (
    SearchCandidate,
    SearchAnalysisResult,
)

from model.llm import get_search_model


def analyze_candidates(
    query: str,
    candidates: list[SearchCandidate],
) -> SearchAnalysisResult:

    if not candidates:
        return SearchAnalysisResult(
            judgments=[]
        )

    prompt = build_search_prompt(
        query,
        candidates,
    )

    result = get_search_model().invoke(prompt)

    if not isinstance(result, SearchAnalysisResult):
        raise ValueError(
            "Invalid search analysis output"
        )

    expected_ids = set(
        range(1, len(candidates) + 1)
    )

    returned_ids = [
        judgment.candidate_id
        for judgment in result.judgments
    ]

    if (
        set(returned_ids) != expected_ids
        or len(returned_ids) != len(expected_ids)
    ):
        raise ValueError(
            "Missing, duplicate or unknown candidate ID"
        )

    for judgment in result.judgments:
        if judgment.is_relevant:
            reason = judgment.recommendation_reason

            if not reason or not reason.strip():
                raise ValueError(
                    "Missing recommendation reason"
                )

        elif judgment.recommendation_reason is not None:
            raise ValueError(
                "Unexpected reason for unrelated candidate"
            )

    return result