from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response

from ..core.auth import CurrentUserId
from ..core.security import NO_STORE, SettingsDependency
from ..database import connect
from ..schemas.search import HistoryResponse, SearchRequest, SearchResponse, SuggestionQuery, SuggestionResponse
from ..services import search_service


def set_no_store(response: Response) -> None:
    response.headers.update(NO_STORE)


router = APIRouter(prefix="/api/v1/search", tags=["검색"], dependencies=[Depends(set_no_store)])


@router.post(
    "", response_model=SearchResponse,
    summary="기록 검색",
    description=(
        "선택한 범위를 확인하고 AI에 한 번 검색을 요청합니다. AI가 돌려준 문서가 내 문서의 최신 분석 버전이고 "
        "범위 안에 있는지 다시 확인한 뒤 파일 이름과 표시 경로를 붙입니다. 검색에 성공하면 결과가 0건이어도 "
        "최근 검색어를 갱신합니다."
    ),
    response_description="관련도순 문서 목록입니다.",
    responses={
        404: {"description": "선택할 수 있는 폴더 범위가 아닙니다."},
        429: {"description": "일시적 호출 제한입니다. 재시도 시점을 알면 `Retry-After`를 보냅니다."},
        502: {"description": "AI 응답이 계약에 맞지 않거나 내부 연동 설정을 확인해야 합니다."},
        503: {"description": "검색 서비스를 일시적으로 이용할 수 없습니다. 부분 결과는 보내지 않습니다."},
    },
)
def search(body: SearchRequest, user_id: CurrentUserId, settings: SettingsDependency):
    try:
        return {"results": search_service.search(settings, user_id, body)}
    except search_service.SearchError as error:
        return error.response()


@router.get(
    "/suggestions", response_model=SuggestionResponse, response_model_exclude_none=True,
    summary="입력 중 일치하는 폴더·문서 제목 조회",
    description=(
        "검색할 수 있는 폴더·하위 디렉터리 이름과 문서 제목에서 입력 문자열을 포함하는 항목을 찾습니다. "
        "범위를 골랐다면 그 안에서만 찾습니다. 문서 본문은 보지 않습니다."
    ),
    response_description="일치하는 폴더와 문서 제목입니다.",
    responses={404: {"description": "선택할 수 있는 폴더 범위가 아닙니다."}},
)
def list_suggestions(params: Annotated[SuggestionQuery, Query()], user_id: CurrentUserId,
                     settings: SettingsDependency):
    with connect(settings) as db:
        return {"suggestions": search_service.list_suggestions(db, user_id, params)}


@router.get(
    "/history", response_model=HistoryResponse,
    summary="최근 검색어 조회",
    description="같은 계정의 최근 검색어를 최신순으로 최대 10개 돌려줍니다. 모든 기기에서 같은 목록입니다.",
    response_description="최근 검색어 목록입니다.",
)
def list_history(user_id: CurrentUserId, settings: SettingsDependency):
    with connect(settings) as db:
        return {"recent_searches": search_service.list_history(db, user_id)}


@router.delete(
    "/history", status_code=204,
    summary="검색 기록 전체 삭제",
    response_description="삭제했습니다. 본문은 없습니다.",
)
def clear_history(user_id: CurrentUserId, settings: SettingsDependency):
    with connect(settings) as db:
        search_service.clear_history(db, user_id)
    return Response(status_code=204, headers=NO_STORE)


@router.delete(
    "/history/{history_id}", status_code=204,
    summary="검색 기록 한 건 삭제",
    response_description="삭제했습니다. 본문은 없습니다.",
    responses={404: {"description": "내 계정에 해당 검색 기록이 없습니다."}},
)
def delete_history(history_id: UUID, user_id: CurrentUserId, settings: SettingsDependency):
    with connect(settings) as db:
        search_service.delete_history(db, user_id, history_id)
    return Response(status_code=204, headers=NO_STORE)
