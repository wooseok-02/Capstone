"""AI 서버 호출. Modal 프록시 인증 토큰(Modal-Key, Modal-Secret)으로 인증하고, 로컬 경로 등 개인정보는 보내지 않는다.

문서 처리는 AI 브랜치 `Upload_API.md` 형식이다. AI가 청크를 DB에 직접 저장하고, 저장한 청크 수와
관련 문서 알림을 같은 응답으로 돌려준다. user_id는 AI가 청크 소유자를 검증·저장하는 데 쓴다.
"""
import math
from dataclasses import dataclass

import httpx

from ..config import Settings


MAX_EMBEDDING_DIM = 16000  # pgvector vector 타입의 최대 차원
MAX_CHUNKS = 20000


class AIError(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class ProcessResult:
    chunk_count: int
    notification: dict | None  # 형식 검증은 알림 저장 단계에서 한다.


def _auth_configured(settings: Settings) -> bool:
    return bool(settings.ai_modal_key and settings.ai_modal_secret)


def processing_configured(settings: Settings) -> bool:
    return bool(settings.ai_process_url) and _auth_configured(settings)


def embedding_configured(settings: Settings) -> bool:
    return bool(settings.ai_embed_url) and _auth_configured(settings)


def _error_code(data: dict) -> str | None:
    # AI가 보낸 오류 코드는 형식이 맞을 때만 그대로 저장한다. message는 본문이 섞일 수 있어 저장하지 않는다.
    code = data.get("error_code")
    if isinstance(code, str) and code.replace("_", "").isalnum() and len(code) <= 50:
        return code.upper()
    return None


def _post(settings: Settings, url: str, body: dict) -> dict:
    try:
        response = httpx.post(
            url, json=body, timeout=settings.ai_timeout_seconds,
            headers={"Modal-Key": settings.ai_modal_key, "Modal-Secret": settings.ai_modal_secret},
        )
    except httpx.HTTPError:
        raise AIError("AI_UNREACHABLE") from None
    try:
        data = response.json()
    except ValueError:
        data = None
    if response.status_code != 200:
        # 처리 실패는 500과 함께 {"status": "failed", "error_code": ...}로 온다. Modal 인증 실패는 401이다.
        code = _error_code(data) if isinstance(data, dict) else None
        raise AIError(code or f"AI_HTTP_{response.status_code}")
    if not isinstance(data, dict):
        raise AIError("AI_INVALID_RESPONSE")
    return data


def to_vector(values) -> str:
    if not isinstance(values, list) or not 0 < len(values) <= MAX_EMBEDDING_DIM:
        raise AIError("AI_INVALID_EMBEDDING")
    numbers = []
    for value in values:
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise AIError("AI_INVALID_EMBEDDING")
        numbers.append(repr(float(value)))
    return "[" + ",".join(numbers) + "]"


def process_document(settings: Settings, user_id: int, document_version_id: str, file_url: str) -> ProcessResult:
    data = _post(settings, settings.ai_process_url, {
        "user_id": user_id,
        "document_version_id": document_version_id,
        "file_url": file_url,
    })
    if data.get("document_version_id") != document_version_id:
        raise AIError("AI_VERSION_MISMATCH")
    if data.get("status") != "success":
        raise AIError(_error_code(data) or "AI_PROCESSING_FAILED")
    count = data.get("chunk_count")
    if isinstance(count, bool) or not isinstance(count, int) or not 0 < count <= MAX_CHUNKS:
        raise AIError("AI_INVALID_RESPONSE")
    notification = data.get("notification")
    return ProcessResult(count, notification if isinstance(notification, dict) else None)


def embed_query(settings: Settings, text: str) -> str:
    # TODO: 검색어 임베딩 요청 형식은 미정이다. 현재 가정: {"text"} → {"embedding": [...]}
    data = _post(settings, settings.ai_embed_url, {"text": text})
    return to_vector(data.get("embedding"))
