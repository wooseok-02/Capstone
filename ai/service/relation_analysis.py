import logging
import os
import time

from langchain_core.exceptions import OutputParserException
from openai import (
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    RateLimitError,
)
from pydantic import ValidationError

from model.llm import get_relation_model
from prompt.relation_prompt import RELATION_PROMPT
from schema.relation import RelationAnalysisResult,RelationshipType
from schema.similarity import CandidatePair


logger = logging.getLogger(__name__)


RETRYABLE_ERRORS = (
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    RateLimitError,
    OutputParserException,
    ValidationError,
)


def analyze_relation(
    candidate: CandidatePair,
) -> RelationAnalysisResult | None:

    max_attempts = int(
        os.getenv("LLM_MAX_ATTEMPTS", "3")
    )

    if max_attempts < 1:
        raise ValueError("LLM_MAX_ATTEMPTS must be at least 1.")

    messages = RELATION_PROMPT.invoke(
        {
            "source_text": candidate.source.chunk_text,
            "related_text": candidate.related.chunk_text,
        }
    )

    for attempt in range(1, max_attempts + 1):
        try:
            model = get_relation_model()

            result = model.invoke(messages)

            if not isinstance(result, RelationAnalysisResult):
                raise OutputParserException(
                    "Invalid relation analysis result."
                )

            if not result.reason.strip():
                raise OutputParserException(
                    "Empty relation analysis reason."
                )

            content = result.notification_content

            if result.relationship_type == RelationshipType.UNRELATED:
                if content is not None:
                    raise OutputParserException(
                        "Unrelated records must not contain "
                        "notification content."
                    )

            else:
                if content is None:
                    raise OutputParserException(
                        "Related records must contain "
                        "notification content."
                    )

                if not content.title.strip():
                    raise OutputParserException(
                        "Empty notification title."
                    )

                if not content.bubble_message.strip():
                    raise OutputParserException(
                        "Empty notification bubble message."
                    )

            return result

        except RETRYABLE_ERRORS as exc:
            logger.warning(
                "Relation analysis failed: attempt=%d/%d, error=%s",
                attempt,
                max_attempts,
                type(exc).__name__,
            )

            if attempt < max_attempts:
                time.sleep(2 ** (attempt - 1))

        except Exception as exc:
            logger.error(
                "Non-retryable relation analysis error: %s",
                type(exc).__name__,
            )

            return None

    logger.error(
        "Relation analysis failed after %d attempts.",
        max_attempts,
    )

    return None