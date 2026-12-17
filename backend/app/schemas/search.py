import unicodedata
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from ..core.paths import validate_relative_path


MAX_QUERY_LENGTH = 2000


def clean_query(value: str) -> str:
    # 검색 기록의 같은 검색어 판단이 운영체제(NFC·NFD)에 따라 갈리지 않도록 NFC로 맞춘다.
    value = unicodedata.normalize("NFC", value).strip()
    if not value:
        raise ValueError("검색어를 입력하세요.")
    if len(value) > MAX_QUERY_LENGTH:
        raise ValueError(f"검색어는 {MAX_QUERY_LENGTH}자 이하로 입력하세요.")
    return value


def clean_directory(value: str | None) -> str | None:
    return None if value is None else validate_relative_path(value, "디렉터리")


class FolderScope(BaseModel):
    folder_id: UUID = Field(description="검색할 등록 폴더 ID입니다.")
    directory: str | None = Field(
        default=None,
        description="등록 폴더 기준 상대 디렉터리입니다. 구분자는 `/`이고 하위 폴더까지 포함합니다. 생략하면 폴더 전체입니다.",
        examples=["재무"],
    )

    @field_validator("directory")
    @classmethod
    def check_directory(cls, value: str | None) -> str | None:
        return clean_directory(value)

    def to_ai(self) -> dict:
        body = {"folder_id": str(self.folder_id)}
        if self.directory is not None:
            body["directory"] = self.directory
        return body


class SearchRequest(BaseModel):
    query: str = Field(description="검색어입니다. 앞뒤 공백을 지운 뒤 1~2000자여야 합니다.", examples=["예산 변화"])
    scope: FolderScope | None = Field(default=None, description="검색 범위입니다. 생략하면 내 문서 전체를 검색합니다.")

    @field_validator("query")
    @classmethod
    def check_query(cls, value: str) -> str:
        return clean_query(value)


class SearchHit(BaseModel):
    document_id: UUID = Field(description="문서 ID입니다.")
    version: int = Field(description="검색된 원본의 버전 번호입니다. 다운로드 URL 발급에 그대로 씁니다.")
    file_name: str = Field(description="파일 이름입니다.")
    display_path: str = Field(description="등록 폴더 이름을 앞에 붙인 표시용 경로입니다. 기기의 절대 경로가 아닙니다.")
    evidence_text: str = Field(description="저장된 청크에서 발췌한 근거 원문입니다.")
    recommendation_reason: str = Field(description="검색어와 근거 원문이 왜 연결되는지 설명하는 짧은 한국어 문장입니다.")


class SearchResponse(BaseModel):
    results: list[SearchHit] = Field(description="관련도순 문서 목록입니다. 최대 10개이며, 없으면 빈 배열입니다.")


class SuggestionQuery(BaseModel):
    q: str = Field(description="입력 중인 문자열입니다.", examples=["재무"])
    folder_id: UUID | None = Field(default=None, description="이미 선택한 등록 폴더 ID입니다.")
    directory: str | None = Field(default=None, description="이미 선택한 상대 디렉터리입니다. `folder_id`와 함께 씁니다.")

    @field_validator("q")
    @classmethod
    def check_q(cls, value: str) -> str:
        return clean_query(value)

    @field_validator("directory")
    @classmethod
    def check_directory(cls, value: str | None) -> str | None:
        return clean_directory(value)

    @model_validator(mode="after")
    def check_scope(self):
        if self.directory is not None and self.folder_id is None:
            raise ValueError("directory는 folder_id와 함께 보내야 합니다.")
        return self

    def scope(self) -> FolderScope | None:
        if self.folder_id is None:
            return None
        return FolderScope(folder_id=self.folder_id, directory=self.directory)


class FolderSuggestion(BaseModel):
    kind: Literal["folder"] = Field(description="폴더 제안입니다.")
    text: str = Field(description="실제 폴더 이름입니다.")
    scope: FolderScope = Field(description="이 폴더를 선택했을 때 검색 범위입니다.")


class DocumentSuggestion(BaseModel):
    kind: Literal["document"] = Field(description="문서 제안입니다.")
    text: str = Field(description="실제 문서 제목입니다. 선택하면 검색어로 씁니다.")


class SuggestionResponse(BaseModel):
    suggestions: list[FolderSuggestion | DocumentSuggestion] = Field(
        description="일치하는 폴더가 먼저, 문서가 뒤에 옵니다. 없으면 빈 배열입니다.",
    )


class HistoryItem(BaseModel):
    id: UUID = Field(description="검색 기록 ID입니다.")
    query: str = Field(description="검색어입니다.")
    searched_at: datetime = Field(description="마지막으로 검색한 시각입니다.")


class HistoryResponse(BaseModel):
    recent_searches: list[HistoryItem] = Field(description="최신순 최근 검색어입니다. 최대 10개입니다.")
