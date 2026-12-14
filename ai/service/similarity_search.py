from argparse import ArgumentParser
from time import perf_counter
from uuid import UUID

from database.connection import get_connection
from repository.similarity_repository import (
    load_search_source,
    search_candidate_pairs,
)
from schema.similarity import CandidatePair, SearchResult


def search_document_candidates(
    *, user_id: int, document_version_id: UUID,
) -> SearchResult:
    started = perf_counter()

    with get_connection() as conn:
        source_document_id = load_search_source(
            conn, user_id=user_id, document_version_id=document_version_id,
        )
        query_started = perf_counter()
        rows = search_candidate_pairs(
            conn,
            user_id=user_id,
            document_version_id=document_version_id,
            source_document_id=source_document_id,
        )
        candidate_query_ms = (perf_counter() - query_started) * 1_000

    candidates = [
        CandidatePair.from_row(row, rank=rank)
        for rank, row in enumerate(rows, start=1)
    ]
    return SearchResult(
        document_version_id=document_version_id,
        candidates=candidates,
        candidate_query_ms=candidate_query_ms,
        total_ms=(perf_counter() - started) * 1_000,
    )


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--user-id", type=int, required=True)
    parser.add_argument("--document-version-id", type=UUID, required=True)
    args = parser.parse_args()
    try:
        result = search_document_candidates(
            user_id=args.user_id, document_version_id=args.document_version_id,
        )
    except LookupError as exc:
        parser.exit(1, f"{exc}\n")
    print(result.model_dump_json(indent=2))