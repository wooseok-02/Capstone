import pytest
from langchain_core.documents import Document

from service.simiiar import search_similar_chunks


def test_search_returns_both_chunks_from_the_single_best_pair():
    new_chunks = [Document(page_content="다른 주제"), Document(page_content="마감은 12일이다.")]
    existing_chunks = [
        Document(page_content="다른 일정"),
        Document(page_content="마감은 10일이다.", metadata={"page_number": 2}),
    ]

    results = search_similar_chunks(
        [[1.0, 0.0], [0.0, 2.0]],
        [[1.0, 1.0], [0.0, 3.0]],
        existing_chunks,
        new_chunks=new_chunks,
    )

    assert len(results) == 1
    result = results[0]
    assert result["new_chunk_index"] == 1
    assert result["existing_chunk_index"] == 1
    assert result["new_chunk_content"] == "마감은 12일이다."
    assert result["chunk_content"] == "마감은 10일이다."
    assert result["similarity_score"] == pytest.approx(1.0)
