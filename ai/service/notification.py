from schema.relation import (
    RelationAnalysisResult,
    RelationshipType,
)
from schema.similarity import CandidatePair


def validate_excerpt(
    excerpt: str,
    original_text: str,
) -> str:

    if excerpt.strip() and excerpt in original_text:
        return excerpt

    return original_text


def build_notification(
    candidate: CandidatePair | None,
    analysis: RelationAnalysisResult | None,
) -> dict | None:

    if candidate is None or analysis is None:
        return None

    if analysis.relationship_type == RelationshipType.UNRELATED:
        return None

    content = analysis.notification_content

    if content is None:
        return None

    source_excerpt = validate_excerpt(
        excerpt=content.source_excerpt,
        original_text=candidate.source.chunk_text,
    )

    related_excerpt = validate_excerpt(
        excerpt=content.related_excerpt,
        original_text=candidate.related.chunk_text,
    )

    return {
        "title": content.title,
        "bubble_message": content.bubble_message,
        "related_documents": [
            {
                "related_document_version_id": (
                    candidate.related.document_version_id
                ),
                "relationship_type": (
                    analysis.relationship_type.value
                ),
                "connection_reason": analysis.reason,
                "source_excerpt": source_excerpt,
                "related_excerpt": related_excerpt,
            }
        ],
    }