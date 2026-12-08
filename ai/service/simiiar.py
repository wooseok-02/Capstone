from typing import Any

import numpy as np
from langchain_core.documents import Document


# 이미 만들어진 벡터를 비교해 코사인 유사도가 가장 높은 청크 한 쌍을 반환한다.
def search_similar_chunks(
    new_vectors: list[list[float]],
    existing_vectors: list[list[float]],
    existing_chunks: list[Document],
    *,
    new_chunks: list[Document],
) -> list[dict[str, Any]]:
    if len(new_vectors) != len(new_chunks):
        raise ValueError("새 벡터와 청크의 개수가 일치해야 합니다.")
    if len(existing_vectors) != len(existing_chunks):
        raise ValueError("기존 벡터와 청크의 개수가 일치해야 합니다.")

    # 새 벡터나 비교할 기존 벡터가 없으면 빈 목록을 반환한다.
    if not new_vectors or not existing_vectors:
        return []

    # 벡터 목록을 행이 청크이고 열이 임베딩 차원인 NumPy 배열로 변환한다.
    new_matrix = np.asarray(new_vectors, dtype=np.float64)
    existing_matrix = np.asarray(existing_vectors, dtype=np.float64)

    # 두 배열이 같은 임베딩 차원의 2차원 배열인지 확인한다.
    if (
        new_matrix.ndim != 2
        or existing_matrix.ndim != 2
        or new_matrix.shape[1] != existing_matrix.shape[1]
        or new_matrix.shape[1] == 0
    ):
        raise ValueError("새 벡터와 기존 벡터는 같은 차원이어야 합니다.")

    # NaN이나 무한대가 포함된 벡터는 유효한 검색 결과로 취급하지 않는다.
    if not np.isfinite(new_matrix).all() or not np.isfinite(existing_matrix).all():
        raise ValueError("벡터에는 유한한 숫자만 포함되어야 합니다.")

    # 코사인 유사도 계산을 위해 각 청크 벡터의 길이를 구한다.
    new_norms = np.linalg.norm(new_matrix, axis=1, keepdims=True)
    existing_norms = np.linalg.norm(existing_matrix, axis=1, keepdims=True)

    # 길이가 0인 벡터는 코사인 유사도를 정의할 수 없으므로 오류로 알린다.
    if np.any(new_norms == 0) or np.any(existing_norms == 0):
        raise ValueError("길이가 0인 벡터는 비교할 수 없습니다.")

    # 각 벡터를 길이로 나누어 길이가 1인 벡터로 정규화한다.
    normalized_new = new_matrix / new_norms
    normalized_existing = existing_matrix / existing_norms

    # 모든 새 청크와 모든 기존 청크 사이의 코사인 유사도를 계산한다.
    similarities = normalized_new @ normalized_existing.T

    # 부동소수점 오차로 유사도가 -1 또는 1을 아주 조금 벗어나는 것을 보정한다.
    similarities = np.clip(similarities, -1.0, 1.0)

    # 동점이면 기존 청크 순서를 먼저, 다음으로 새 청크 순서를 따른다.
    scores_by_existing_chunk = similarities.T
    existing_index, new_index = np.unravel_index(
        scores_by_existing_chunk.argmax(), scores_by_existing_chunk.shape
    )
    new_chunk = new_chunks[new_index]
    existing_chunk = existing_chunks[existing_index]
    return [
        {
            "similarity_score": float(similarities[new_index, existing_index]),
            "new_chunk_index": int(new_index),
            "new_chunk_content": new_chunk.page_content,
            "new_page": new_chunk.metadata.get("page_number", new_chunk.metadata.get("page")),
            "existing_chunk_index": int(existing_index),
            "chunk_content": existing_chunk.page_content,
            "page": existing_chunk.metadata.get("page_number", existing_chunk.metadata.get("page")),
        }
    ]


# 아직 벡터가 없는 경우 기존 임베딩 코드를 호출한 뒤 같은 검색 함수를 사용한다.
def analyze_similarity(
    new_chunks: list[Document], existing_chunks: list[Document]
) -> list[dict[str, Any]]:
    # 비교 대상이 없으면 임베딩 모델을 불러오지 않고 빈 목록을 반환한다.
    if not new_chunks or not existing_chunks:
        return []

    # 기존 파일은 수정하지 않고 필요할 때 임베딩 함수를 가져온다.
    from service.embedding.embedding import embed_documents

    # 새 청크와 기존 청크를 한 번에 임베딩해 같은 모델을 사용하고 모델 중복 로딩을 피한다.
    vectors = embed_documents(new_chunks + existing_chunks)

    # 임베딩 결과가 입력 청크 개수와 일치하는지 확인한다.
    if len(vectors) != len(new_chunks) + len(existing_chunks):
        raise ValueError("청크와 임베딩 결과의 개수가 일치해야 합니다.")

    # 입력 순서에 맞춰 벡터를 나누고 가장 높은 점수의 청크 쌍을 찾는다.
    return search_similar_chunks(
        vectors[: len(new_chunks)],
        vectors[len(new_chunks) :],
        existing_chunks,
        new_chunks=new_chunks,
    )
