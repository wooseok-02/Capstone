from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from repository.chunk_repository import save_chunks
from schema.chunk import ChunkRecord
from schema.request import UploadRequest
from schema.response import UploadFailedResponse, UploadSuccessResponse
from service.similarity_search import search_document_candidates

import logging
import shutil
from tempfile import SpooledTemporaryFile
from urllib.request import urlopen

from service.embedding.embedding import embed_documents
from service.embedding.file_chunker import chunk_documents
from service.embedding.file_loader import load_file
from service.candidate_selection import select_candidate

from service.relation_analysis import analyze_relation
from schema.relation import RelationshipType

app = FastAPI()
logger = logging.getLogger(__name__)


@app.post(
    "/upload",
    response_model=UploadSuccessResponse,
    responses={500: {"model": UploadFailedResponse}},
)
def receive_folder_file(
    request: UploadRequest,
) -> UploadSuccessResponse | JSONResponse:
    stage = "download"

    try:
        file_url = str(request.file_url)
        file_name = PurePosixPath(unquote(urlsplit(file_url).path)).name

        with SpooledTemporaryFile(max_size=8 * 1024 * 1024) as file:
            with urlopen(file_url, timeout=30) as source:
                shutil.copyfileobj(source, file)
            file.seek(0)

            stage = "load"
            documents = load_file(file, file_name)

        stage = "chunk"
        chunks = chunk_documents(documents, chunk_size=100, chunk_overlap=50)
        if not chunks:
            raise ValueError("No chunks were produced")

        stage = "embed"
        vectors = embed_documents(chunks)
        if len(vectors) != len(chunks):
            raise ValueError("Chunk and embedding counts do not match")

        records = []
        for chunk, vector in zip(chunks, vectors, strict=True):
            page_number = chunk.metadata.get(
                "page_number", chunk.metadata.get("page")
            )
            records.append(
                ChunkRecord(
                    chunk_text=chunk.page_content,
                    embedding=vector,
                    page_numbers=[page_number] if page_number is not None else None,
                )
            )

        # 기존 코드에서 EmbeddingSuccessResponse를 만들던 자리에 DB 저장
        stage = "save"
        saved = save_chunks(
            user_id=request.user_id,
            document_version_id=request.document_version_id,
            chunks=records,
        )

    except Exception:
        logger.exception(
            "Upload failed at %s for document_version_id=%s",
            stage,
            request.document_version_id,
        )
        failed = UploadFailedResponse(
            document_version_id=request.document_version_id,
            error_code=(
                "DB_SAVE_FAILED" if stage == "save" else "DOCUMENT_PROCESSING_FAILED"
            ),
            message=(
                "청크 데이터 저장에 실패했습니다."
                if stage == "save"
                else "문서를 처리하지 못했습니다."
            ),
        )
        return JSONResponse(status_code=500, content=failed.model_dump(mode="json"))

    # save_chunks()가 정상 반환한 뒤 검색
    try:
        result = search_document_candidates(
            user_id=request.user_id,
            document_version_id=request.document_version_id,
        )
        # 작업 07: 기존 후보 선별 코드
        selected_candidate = select_candidate(search_result)

        # 작업 08: 신규 추가
        relation_result = None

        if selected_candidate is not None:
            relation_result = analyze_relation(
                selected_candidate
            )

            if relation_result is not None:
                if (
                        relation_result.relationship_type
                        == RelationshipType.UNRELATED
                ):
                    # 무관한 기록: 알림 생성 대상에서 제외
                    relation_result = None

        # 작업 09에서 relation_result와
        # selected_candidate를 이용하여 알림 생성 예정

        logger.info(
            "Similarity search version=%s candidates=%d total_ms=%.2f",
            request.document_version_id,
            len(result.candidates),
            result.total_ms,
        )
    except Exception:
        logger.exception(
            "Similarity search failed for document_version_id=%s",
            request.document_version_id,
        )

    return UploadSuccessResponse(
        document_version_id=request.document_version_id,
        chunk_count=saved.chunk_count,
        notification=None,
    )