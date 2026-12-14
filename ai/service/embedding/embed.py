# 내가 직접 만든 임베딩 코드
"""
입력 준비 → 모델 초기화 → 임베딩 실행 → 결과 확인
"""

MODEL_NAME = "sentence-transformers/paraphrase-MiniLM-L3-v2"



# 만약 데스크톱 앱에 설치된 걸 사용하고 싶으면 아래 코드로 "모델 초기화 코드 교체"
"""
MODEL_PATH = '실제 모델이 설치된 경로' 

embedding_model = HuggingFaceEmbeddings(
    model_name=MODEL_PATH,
    model_kwargs={"device": "cpu",
    local_files_only=True,
    },
)
"""

# 2.모델 초기화
from langchain_huggingface import HuggingFaceEmbeddings

embedding_model = HuggingFaceEmbeddings(
    model_name=MODEL_NAME,
    model_kwargs={"device": "cpu"}
)


# 1. 입력 준비 -> 청크된 데이터에서 텍스트만 추출
def embedding(chunks) :
    text = [chunk.page_content for chunk in chunks]

    if not text :
        raise ValueError("임베딩할 텍스트가 없습니다.")

    # Document 형식의 문서의 text를 임베딩한다.
    vectors = embedding_model.embed_documents(text)

    # 벡터 차원 확인
    dimension = len(vectors[0])
    print(dimension)

    return vectors

