
# Upload API

## 1. API 개요

| 항목 | 내용 |
| --- | --- |
| API명 | 문서 임베딩 및 관련 기록 탐색 |
| Method | POST |
| Endpoint | `/upload` |
| 요청 방향 | Back → AI |
| 응답 방향 | AI → Back |
| 설명 | 원본 문서를 로드·청킹·임베딩하여 DB에 저장하고, 관련 기록이 존재하면 알림 내용을 생성하여 반환한다. |

## 2. 요청 데이터 (Request)

```json
{
  "user_id": "bigint",
  "document_version_id": "UUID",
  "file_url": "https://r2.example.com/document.md"
}
```

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| user_id | bigint | 문서 소유 사용자 ID |
| document_version_id | UUID | 처리할 문서 버전 ID |
| file_url | String | R2 원본 문서 조회 URL |

## 3. 응답 데이터 (Response)

### 3-1. DB 저장 성공 / 알림 있음

**200 OK**

```json
{
  "status": "success",
  "document_version_id": "UUID",
  "chunk_count": 12,
  "notification": {
    "title": "알림 제목",
    "bubble_message": "말풍선 문구",
    "related_documents": [
      {
        "related_document_version_id": "UUID",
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
  "document_version_id": "UUID",
  "chunk_count": 12,
  "notification": null
}
```

### 3-3. 문서 처리 또는 DB 저장 실패

**500 Internal Server Error**

```json
{
  "status": "failed",
  "document_version_id": "UUID",
  "error_code": "DB_SAVE_FAILED",
  "message": "청크 데이터 저장에 실패했습니다.",
  "notification": null
}
```

## 4. 응답 필드 설명

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| status | String | 문서 처리 및 DB 저장 성공 여부 |
| document_version_id | UUID | 처리한 문서 버전 ID |
| chunk_count | Integer | 정상적으로 저장된 청크 개수 |
| notification | Object / Null | 생성된 알림 정보 |
| title | String | 알림 제목 |
| bubble_message | String | 펫 말풍선 문구 |
| related_documents | Array | 관련 문서 목록 |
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

## 5. 전체 처리 흐름

```mermaid
sequenceDiagram
    participant F as Front
    participant B as Back
    participant A as AI
    participant R as R2
    participant D as DB

    F->>B: 문서 업로드 완료 통지
    B->>A: POST /upload
    A->>R: 원본 문서 조회
    R-->>A: 원본 문서 반환

    A->>A: 로드 · 청킹 · 임베딩
    A->>D: Chunk 데이터 저장
    D-->>A: 저장 완료

    A->>D: 동일 사용자의 관련 기록 검색
    D-->>A: 검색 결과 반환

    alt 관련 기록 있음
        A->>A: 관계 유형 분류 및 알림 생성
        A-->>B: 저장 결과 + notification
    else 관련 기록 없음 또는 알림 생성 최종 실패
        A-->>B: 저장 결과 + notification null
    end

    B->>D: Chunk 데이터 반영 여부 확인
    D-->>B: 확인 결과

    opt DB 반영 확인 성공 및 알림 있음
        B->>D: 알림 데이터 저장
        D-->>B: 저장 완료
        B-->>F: 알림 정보 전달
    end
```

## 6. AI 내부 처리 흐름

```mermaid
flowchart TD
    A[Upload API 요청] --> B[원본 문서 로드]
    B --> C[청킹]
    C --> D[임베딩]
    D --> E[Chunk DB 저장]

    E --> F{저장 성공 여부}
    F -->|실패| G[failed 응답 반환]
    F -->|성공| H[유사도 검색]

    H --> I{관련 기록 존재 여부}
    I -->|없음| N[notification null]
    I -->|있음| J[문서 관계 유형 분류 및 알림 생성]

    J --> K{알림 생성 성공 여부}
    K -->|성공| M[알림 데이터 반환]
    K -->|실패| L{재시도 가능 여부}

    L -->|가능| J
    L -->|불가능| O[실패 로그 기록]
    O --> N

    M --> P[success 응답 반환]
    N --> P

    classDef success fill:#dcfce7,stroke:#16a34a,color:#166534
    classDef failure fill:#fee2e2,stroke:#dc2626,color:#991b1b
    classDef retry fill:#fef3c7,stroke:#d97706,color:#92400e
    classDef process fill:#dbeafe,stroke:#2563eb,color:#1e40af

    class P,M success
    class G failure
    class L,O retry
    class B,C,D,E,H,J process
```

## 7. 실패 처리 정책

> 알림 생성 실패는 AI 내부에서 처리하며, Back에는 알림 생성 관련 오류를 전달하지 않는다.

| 상황 | AI 내부 처리 | Back 응답 |
| --- | --- | --- |
| DB 저장 성공 / 알림 생성 성공 | 알림 데이터 반환 | success |
| DB 저장 성공 / 관련 기록 없음 | 알림 생성 생략 | success, notification: null |
| DB 저장 성공 / 알림 생성 실패 | 내부 재시도 | 재시도 결과에 따라 반환 |
| 알림 생성 재시도 최종 실패 | 오류 로그 기록 및 알림 생성 종료 | success, notification: null |
| 로드·청킹·임베딩·DB 저장 실패 | 문서 처리 실패 | failed |

### 처리 원칙

- 알림 생성에 실패하더라도 정상적으로 저장된 Chunk 데이터는 유지한다.
- 알림 생성 실패 시 해당 작업만 내부적으로 재시도한다.
- 재시도 최종 실패 시 내부 로그를 기록한다.
- 알림 생성 관련 오류는 Back에 전달하지 않는다.
- Back은 notification의 존재 여부만 확인한다.
- 문서 처리 또는 Chunk DB 저장 실패는 정상적인 실패 응답으로 반환한다.
- 재시도 횟수, 간격 및 대상 오류는 AI 내부 구현 사항으로 관리한다.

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

## 9. 기존 API 변경 사항

- Request에 user_id 추가
- AI가 Chunk 데이터를 DB에 직접 저장
- 임베딩 완료 후 별도 요청 없이 유사도 검색 진행
- 문서 관계 유형 분류 및 알림 내용 생성
- 기존 Response에 notification 필드 추가
- 알림 생성 실패 시 AI 내부 재시도 처리
- 별도의 유사도 검색 및 알림 생성 API는 추가하지 않음
