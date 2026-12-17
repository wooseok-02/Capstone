import logging

from fastapi import APIRouter, HTTPException
from openai import (
    RateLimitError,
    APIConnectionError,
    APITimeoutError,
)
from psycopg import OperationalError

from schema.search import (
    SearchRequest,
    SearchResponse,
)
from repository.record_search_repository import (
    ScopeNotFoundError,
)
from service.record_search import run_record_search


logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "/search",
    response_model=SearchResponse,
    responses={
        401: {"description": "Modal authentication failed"},
        404: {"description": "Search scope not found"},
        429: {"description": "Rate limited"},
        500: {"description": "Internal search error"},
        503: {"description": "Search unavailable"},
    },
)
def search_records(
    request: SearchRequest,
) -> SearchResponse:

    try:
        return run_record_search(request)

    except ScopeNotFoundError:
        raise HTTPException(
            status_code=404,
            detail="Search scope not found",
        )

    except RateLimitError:
        raise HTTPException(
            status_code=429,
            detail="Search rate limited",
        )

    except (
        OperationalError,
        APIConnectionError,
        APITimeoutError,
    ):
        logger.exception(
            "Record search temporarily unavailable"
        )
        raise HTTPException(
            status_code=503,
            detail="Search temporarily unavailable",
        )

    except Exception:
        logger.exception(
            "Record search failed"
        )
        raise HTTPException(
            status_code=500,
            detail="Record search failed",
        )