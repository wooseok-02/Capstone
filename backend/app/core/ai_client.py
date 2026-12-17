"""AI 서버 호출. Modal 프록시 인증 토큰(Modal-Key, Modal-Secret)으로 인증하고, 로컬 경로 등 개인정보는 보내지 않는다.

문서 처리는 AI 브랜치 `Upload_API.md` 형식이다. AI가 청크를 DB에 직접 저장하고, 저장한 청크 수와
관련 문서 알림을 같은 응답으로 돌려준다. user_id는 AI가 청크 소유자를 검증·저장하는 데 쓴다.

검색은 AI `POST /search` 형식이다. AI가 검색, 근거 원문 선택, 추천 이유 작성을 한 번에 처리한다.
"""
import re
import time
from dataclasses import dataclass
from uuid import UUID

import httpx

from ..config import Settings


MAX_CHUNKS = 20000
MAX_SEARCH_RESULTS = 10
# Modal은 150초 안에 끝나지 않으면 303으로 결과 주소를 준다. 그 주소도 최대 150초씩 기다리므로 횟수는 넉넉히 둔다.
MAX_REDIRECTS = 20
# Retry-After는 초(숫자) 또는 HTTP 날짜다. 응답 헤더에 그대로 옮기므로 안전한 문자만 받는다.
RETRY_AFTER = re.compile(r"^[0-9A-Za-z ,:]{1,64}$")


class AIError(Exception):
    def __init__(self, code: str, status_code: int | None = None, retry_after: str | None = None):
        super().__init__(code)
        self.code = code
        # AI가 200이 아닌 응답을 보냈을 때의 HTTP 상태. 연결 실패나 시간 초과면 None이다.
        self.status_code = status_code
        self.retry_after = retry_after


@dataclass(frozen=True)
class ProcessResult:
    chunk_count: int
    notification: dict | None  # 형식 검증은 알림 저장 단계에서 한다.


def _auth_configured(settings: Settings) -> bool:
    return bool(settings.ai_modal_key and settings.ai_modal_secret)


def processing_configured(settings: Settings) -> bool:
    return bool(settings.ai_process_url) and _auth_configured(settings)


def search_configured(settings: Settings) -> bool:
    return bool(settings.ai_search_url) and _auth_configured(settings)


def _error_code(data: dict) -> str | None:
    # AI가 보낸 오류 코드는 형식이 맞을 때만 그대로 저장한다. message는 본문이 섞일 수 있어 저장하지 않는다.
    code = data.get("error_code")
    if isinstance(code, str) and code.replace("_", "").isalnum() and len(code) <= 50:
        return code.upper()
    return None


def _same_origin(a: httpx.URL, b: httpx.URL) -> bool:
    return (a.scheme, a.host, a.port) == (b.scheme, b.host, b.port)


def _send(settings: Settings, url: str, body: dict, deadline: float) -> httpx.Response:
    """요청을 보내고, Modal의 303(처리 중, 결과 주소 안내)은 전체 제한 시간 안에서 따라간다.

    제한 시간은 요청 한 번이 아니라 문서 하나(검색 하나) 전체에 적용된다.
    Modal 토큰은 원래 AI 주소와 같은 호스트로 가는 요청에만 붙인다.
    """
    headers = {"Modal-Key": settings.ai_modal_key, "Modal-Secret": settings.ai_modal_secret}
    origin = httpx.URL(url)
    target = origin
    for hop in range(MAX_REDIRECTS + 1):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise AIError("AI_TIMEOUT")
        try:
            if hop == 0:
                response = httpx.post(url, json=body, timeout=remaining, headers=headers)
            else:
                response = httpx.get(target, timeout=remaining, headers=headers)
        except httpx.TimeoutException:
            if deadline - time.monotonic() <= 0:
                raise AIError("AI_TIMEOUT") from None
            raise AIError("AI_UNREACHABLE") from None
        except httpx.HTTPError:
            # 업로드 실패 코드(AI_UNREACHABLE)는 API 문서에 공개된 값이라 그대로 둔다.
            raise AIError("AI_UNREACHABLE") from None
        if response.status_code != 303:
            return response
        location = response.headers.get("Location")
        if not location:
            raise AIError("AI_INVALID_RESPONSE")
        try:
            target = origin.join(location) if hop == 0 else target.join(location)
        except httpx.InvalidURL:
            raise AIError("AI_INVALID_RESPONSE") from None
        if not _same_origin(origin, target):
            # 다른 호스트로 토큰을 보내지 않는다.
            raise AIError("AI_INVALID_REDIRECT")
    raise AIError("AI_TIMEOUT")


def _post(settings: Settings, url: str, body: dict, timeout: int | None = None) -> dict:
    deadline = time.monotonic() + (timeout or settings.ai_timeout_seconds)
    response = _send(settings, url, body, deadline)
    try:
        data = response.json()
    except ValueError:
        data = None
    if response.status_code != 200:
        # 처리 실패는 500과 함께 {"status": "failed", "error_code": ...}로 온다. Modal 인증 실패는 401이다.
        code = _error_code(data) if isinstance(data, dict) else None
        retry_after = response.headers.get("Retry-After", "").strip()
        raise AIError(
            code or f"AI_HTTP_{response.status_code}", response.status_code,
            retry_after if RETRY_AFTER.match(retry_after) else None,
        )
    if not isinstance(data, dict):
        raise AIError("AI_INVALID_RESPONSE")
    return data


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


def _search_hit(item) -> dict:
    if not isinstance(item, dict):
        raise AIError("AI_INVALID_RESPONSE")
    try:
        document_id = UUID(item.get("document_id"))
    except (TypeError, ValueError, AttributeError):
        raise AIError("AI_INVALID_RESPONSE") from None
    version = item.get("version")
    if isinstance(version, bool) or not isinstance(version, int) or version < 1:
        raise AIError("AI_INVALID_RESPONSE")
    texts = {}
    for name in ("evidence_text", "recommendation_reason"):
        value = item.get(name)
        if not isinstance(value, str) or not value.strip():
            raise AIError("AI_INVALID_RESPONSE")
        texts[name] = value.strip()
    return {"document_id": document_id, "version": version, **texts}


def search_records(settings: Settings, user_id: int, query: str, scope: dict | None) -> list[dict]:
    """AI 검색 결과를 관련도순으로 돌려준다. 형식이 하나라도 어긋나면 일부만 쓰지 않고 전체를 오류로 본다."""
    body = {"query": query, "user_id": user_id}
    if scope is not None:
        body["scope"] = scope
    data = _post(settings, settings.ai_search_url, body, settings.ai_search_timeout_seconds)
    results = data.get("results")
    if not isinstance(results, list) or len(results) > MAX_SEARCH_RESULTS:
        raise AIError("AI_INVALID_RESPONSE")
    return [_search_hit(item) for item in results]
