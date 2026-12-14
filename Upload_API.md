# Upload API

## 1. API 개요

| 항목 | 내용 |
| --- | --- |
| API명 | 문서 임베딩 및 관련 기록 탐색 |
| Base URL | `https://wooseok-02--capstone-ai-fastapi-app.us-east.modal.run` |
| Method | POST |
| Endpoint | `/upload` |
| 인증 | Modal Proxy Token (`main` 환경 접근 권한 필요) |
| Content-Type | `application/json` |
| 요청 방향 | Back → AI |
| 응답 방향 | AI → Back |
| 설명 | 원본 문서를 로드·청킹·임베딩하여 DB에 저장하고, 관련 기록이 존재하면 알림 내용을 생성하여 반환한다. |
| OpenAPI / Swagger | `/openapi.json` / `/docs` (인증 필요) |

## 2. 요청 데이터 (Request)

### 인증 헤더

```http
Content-Type: application/json
Modal-Key: <PROXY_TOKEN_ID>
Modal-Secret: <PROXY_TOKEN_SECRET>
```

- 토큰은 Back의 환경 변수로 관리하며 실제 값은 Git이나 Front에 노출하지 않는다.
- 인증 정보가 없거나 유효하지 않으면 Modal에서 요청을 차단한다.

### Request Body

```json
{
  "user_id": 7,
  "document_version_id": "11111111-1111-4111-8111-111111111111",
  "file_url": "https://r2.example.com/document.md"
}
```

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| user_id | Integer (DB: bigint) | 문서 소유 사용자 ID |
| document_version_id | UUID | 처리할 문서 버전 ID |
| file_url | HTTP(S) URL | AI 서버에서 다운로드 가능한 R2 원본 문서 URL |

모든 필드는 필수이다. Back은 문서 버전 등록을 커밋하고 원본 저장을 완료한 후, 해당 버전의 유효한 다운로드 URL을 전달한다. URL 경로에는 파일 형식 판별을 위한 확장자가 필요하다.

## 3. 응답 데이터 (Response)

### 3-1. DB 저장 성공 / 알림 있음

**200 OK**

```json
{
  "status": "success",
  "document_version_id": "11111111-1111-4111-8111-111111111111",
  "chunk_count": 12,
  "notification": {
    "title": "알림 제목",
    "bubble_message": "말풍선 문구",
    "related_documents": [
      {
        "related_document_version_id": "bb7686c6-0e00-4b32-b488-dabd4155ec09",
        "relationship_type": "conflict",
        "connection_reason": "연결 이유",
        "source_excerpt": "기준 문서 근거 구절",
        "related_excerpt": "관련 문서 근거 구절"
      }
    ]
  }
}
```

### 3-2. DB 저장 성공 / 알림 없음

**200 OK**

```json
{
  "status": "success",
  "document_version_id": "11111111-1111-4111-8111-111111111111",
  "chunk_count": 12,
  "notification": null
}
```

### 3-3. 문서 처리 또는 DB 저장 실패

**500 Internal Server Error**

```json
{
  "status": "failed",
  "document_version_id": "11111111-1111-4111-8111-111111111111",
  "error_code": "DB_SAVE_FAILED",
  "message": "청크 데이터 저장에 실패했습니다.",
  "notification": null
}
```

| error_code | 설명 |
| --- | --- |
| DOCUMENT_PROCESSING_FAILED | 다운로드·로드·청킹·임베딩 실패 |
| DB_SAVE_FAILED | 청크 DB 저장 실패 |

### 3-4. 인증 및 요청 검증 실패

| HTTP 상태 | 설명 |
| --- | --- |
| 401 Unauthorized | Modal 인증 정보 누락·오류 또는 접근 권한 부족 |
| 422 Unprocessable Entity | 요청 필드 누락 또는 형식 오류 |

401은 Modal, 422는 FastAPI의 요청 검증 단계에서 반환하며 위의 AI 응답 객체와 형식이 다를 수 있다.

> 응답 예시는 기존 명세의 `status` 및 실패 시 `notification` 필드를 유지하였다. 해당 필드의 실제 포함 여부와 필수/nullable 정의는 배포된 `/openapi.json`과 최종 대조가 필요하다.

## 4. 응답 필드 설명

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| status | String | 문서 처리 및 DB 저장 성공 여부 (기존 명세, 실제 모델 확인 필요) |
| document_version_id | UUID | 처리한 문서 버전 ID |
| chunk_count | Integer | 정상적으로 저장된 청크 개수 |
| notification | Object / Null | 생성된 알림 정보 |
| title | String | 알림 제목 |
| bubble_message | String | 펫 말풍선 문구 |
| related_documents | Array | 관련 문서 목록 (현재 서비스에서는 최대 1개) |
| related_document_version_id | UUID | 관련 문서 버전 ID |
| relationship_type | Enum | 문서 간 관계 유형 |
| connection_reason | String | 문서 간 연결 이유 |
| source_excerpt | String | 기준 문서의 근거 구절 |
| related_excerpt | String | 관련 문서의 근거 구절 |
| error_code | String | 문서 처리 실패 원인 코드 (실패 시) |
| message | String | 오류 설명 (실패 시) |

### 문서 관계 유형 (relationship_type)

| 값 | 상태 | 설명 |
| --- | --- | --- |
| conflict | 충돌 | 두 기록의 내용이나 주장이 서로 상충하는 경우 |
| similar | 유사 | 관련된 주제나 내용을 다루는 경우 |
| duplicate | 반복 | 실질적으로 동일한 내용이 반복되는 경우 |

`unrelated`는 내부 판별 결과이며 알림에 포함되지 않는다.

## 5. 전체 처리 흐름

```mermaid
sequenceDiagram
    participant F as Front
    participant B as Back
    participant M as Modal 인증
    participant A as AI
    participant R as R2
    participant D as DB

    F->>B: 문서 업로드 완료 통지
    Note over B,D: 원본 저장 및 문서 버전 등록 완료 후 호출
    B->>M: POST /upload + 인증 헤더
    alt 인증 실패
        M-->>B: 401 Unauthorized
    else 인증 성공
        M->>A: 요청 전달
        A->>R: 원본 문서 조회
        R-->>A: 원본 문서 반환
        A->>A: 로드 · 청킹 · 임베딩
        A->>D: Chunk 데이터 저장
        D-->>A: 저장 결과
        alt 문서 처리 또는 저장 실패
            A-->>B: 500 실패 응답
        else 저장 성공
            A->>D: 동일 사용자의 관련 기록 검색
            D-->>A: 검색 결과 반환
            A->>A: Top-1 선별 및 관계 분석
            alt 알림 생성 성공
                A-->>B: 200 저장 결과 + notification
            else 후보 없음 · 무관 · 검색/알림 처리 실패
                A-->>B: 200 저장 결과 + notification null
            end
            B->>D: Chunk 데이터 반영 여부 확인
            D-->>B: 확인 결과
            opt DB 반영 확인 성공 및 알림 있음
                B->>D: 알림 데이터 저장
                D-->>B: 저장 완료
                B-->>F: 알림 정보 전달
            end
        end
    end
```

## 6. AI 내부 처리 흐름

```mermaid
flowchart TD
    A[Upload API 요청] --> B[원본 문서 다운로드 및 로드]
    B --> C[청킹]
    C --> D[임베딩]
    D --> E[Chunk DB 저장]
    B & C & D -->|처리 실패| G[500 failed 응답 반환]
    E --> F{저장 성공 여부}
    F -->|실패| G
    F -->|성공| H[동일 사용자 유사도 검색]
    H -->|검색 실패| O[실패 로그 기록]
    H --> I{Top-1 후보 및 임계값 충족}
    I -->|아니오| N[notification null]
    I -->|예| J[관계 유형 분류 및 알림 내용 생성]
    J -->|무관| N
    J -->|성공| Q[근거 원문 검증 및 알림 객체 조립]
    J -->|실패| L{LLM 재시도 가능 여부}
    L -->|가능| J
    L -->|불가능| O
    Q -->|실패| O
    Q -->|성공| M[알림 데이터 반환]
    O --> N
    M --> P[200 success 응답 반환]
    N --> P

    classDef success fill:#dcfce7,stroke:#16a34a,color:#166534
    classDef failure fill:#fee2e2,stroke:#dc2626,color:#991b1b
    classDef retry fill:#fef3c7,stroke:#d97706,color:#92400e
    classDef process fill:#dbeafe,stroke:#2563eb,color:#1e40af
    class P,M success
    class G failure
    class L,O retry
    class B,C,D,E,H,J,Q process
```

- 검색은 동일 사용자 범위에서 수행하며 동일 문서의 버전은 후보에서 제외한다.
- 서비스에서는 Top-1 후보만 사용하고 현재 설정된 유사도 임계값을 적용한다.
- 정상적인 관계 분석 및 알림 내용 생성은 한 번의 LLM 호출로 수행한다.

## 7. 실패 처리 정책

> 청크 저장 이후 검색·알림 처리 실패는 AI 내부에서 처리하며, Back에는 관련 오류를 전달하지 않는다.

| 상황 | AI 내부 처리 | Back 응답 |
| --- | --- | --- |
| 인증 실패 | Modal에서 요청 차단 | HTTP 401 |
| 요청 검증 실패 | FastAPI에서 요청 차단 | HTTP 422 |
| DB 저장 성공 / 알림 생성 성공 | 알림 데이터 반환 | HTTP 200, success |
| DB 저장 성공 / 후보 없음 또는 무관 | 알림 생성 생략 | HTTP 200, notification: null |
| DB 저장 성공 / 검색 실패 | 오류 로그 기록 | HTTP 200, notification: null |
| LLM 호출 또는 출력 검증 실패 | 재시도 대상 오류만 내부 재시도 (최대 3회 시도) | 재시도 결과에 따라 반환 |
| 알림 처리 최종 실패 | 오류 로그 기록 및 알림 생성 종료 | HTTP 200, notification: null |
| 다운로드·로드·청킹·임베딩·DB 저장 실패 | 문서 처리 실패 | HTTP 500, failed |

### 처리 원칙

- 검색 및 알림 처리에 실패하더라도 정상적으로 저장된 Chunk 데이터는 유지한다.
- LLM 호출 및 출력 검증의 재시도 대상 오류만 내부적으로 재시도한다.
- Back은 HTTP 200일 때 notification의 존재 여부를 확인한다. null의 세부 원인은 응답만으로 구분하지 않는다.
- 문서 처리 또는 Chunk DB 저장 실패는 실패 응답으로 반환한다.
- 요청은 동기 방식이며 Modal 콜드 스타트 및 처리 시간에 따른 타임아웃을 통합 테스트에서 확인한다.
- 타임아웃 발생 시 이미 청크가 저장됐을 수 있으므로 중복 저장·알림 여부를 확인한다.

## 8. 담당 범위

| 작업 | AI | Back |
| --- | :---: | :---: |
| 원본 문서 로드 | ✅ | |
| 청킹·임베딩 | ✅ | |
| Chunk DB 저장 | ✅ | |
| 유사도 검색 | ✅ | |
| 문서 관계 유형 분류 | ✅ | |
| 알림 내용 생성 | ✅ | |
| 알림 생성 실패 및 재시도 처리 | ✅ | |
| Chunk DB 반영 여부 확인 | | ✅ |
| 알림 DB 저장 | | ✅ |
| Front 알림 전달 | | ✅ |
| Modal 인증 적용 및 서버 제공 | ✅ | |
| API 호출 시 인증 헤더 전달 | | ✅ |

## 9. 기존 API 변경 사항

- Request에 user_id 추가 (JSON 정수)
- AI가 Chunk 데이터를 DB에 직접 저장
- 임베딩 완료 후 별도 요청 없이 유사도 검색 진행
- Top-1 후보 선별 및 임계값 검증, 관계 유형 분류 및 알림 내용 생성
- 기존 Response에 notification 필드 추가
- 검색 실패 및 알림 생성 최종 실패 시 정상 저장 결과 유지
- LLM 재시도 대상 오류에 대해 내부 재시도 처리
- 별도의 유사도 검색 및 알림 생성 API는 추가하지 않음
- 기존 Modal 정식 서버 URL 유지, Proxy Token 인증 추가
- Modal에서 SSH 터널을 통해 공용 PostgreSQL에 연결

배포 및 인증 검증 완료 (2026-12-12). 실제 `/upload` 호출부터 Front 알림 표시까지의 팀 통합 테스트는 별도 진행한다.
