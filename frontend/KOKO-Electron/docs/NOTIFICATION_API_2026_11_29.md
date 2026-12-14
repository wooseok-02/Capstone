# KOKO 알림 API 명세서

- 작성 기준: 2026-11-29
- 대상: Electron Frontend 담당자
- 기준 명세: `2026_11_29_openapi.json` (OpenAPI 3.1.0)
- 구현 기준: GitHub `backend` 브랜치의 알림 Router, Service, 인증 코드

## 1. 개요

관련 문서 탐색 결과를 저장하고, 로그인한 사용자가 알림 목록과 상세 내용을 조회하거나 읽음 처리할 수 있도록 하는 API입니다. 현재는 **관련 기록 추천 알림만** 지원합니다.

| Method | Endpoint | 기능 |
|---|---|---|
| GET | `/api/v1/notifications` | 내 알림 목록 조회 |
| GET | `/api/v1/notifications/{notification_id}` | 내 알림 상세 조회 |
| PATCH | `/api/v1/notifications/{notification_id}/read` | 내 알림 읽음 처리 |

### 공통 요청 사항

- Base URL: 기존 Front에서 사용하는 Backend 주소 (로컬 테스트 예: `http://localhost:8000`)
- 인증: 기존 로그인에서 발급받은 Access Token 사용
- 요청 헤더: `Authorization: Bearer <access_token>`
- 성공 응답: HTTP 200, JSON (`application/json`)
- UUID는 JSON 문자열로 전달되며, 날짜는 ISO 8601 형식의 문자열입니다. 시간 표시는 Front에서 사용자 로컬 시간으로 변환합니다.
- 세 API 모두 요청 본문이 없습니다. 목록은 Query Parameter, 상세 및 읽음 처리는 Path Parameter를 사용합니다.
- 회원 ID를 별도로 전달하지 않습니다. Backend가 Access Token으로 회원을 확인합니다.

아래 JSON은 형식을 설명하기 위한 가상 예시이며 실제 서버의 저장 데이터는 아닙니다.

## 2. 내 알림 목록 조회

**`GET /api/v1/notifications`**

메인 작업실의 새 알림 수, 알림 내역, 읽지 않은 알림 필터에 사용합니다. 동일한 계정이라면 어느 PC에서 요청해도 계정 전체 알림을 조회합니다.

### 요청 파라미터

| 이름 | 위치 | 타입 | 필수 | 기본값 | 설명 |
|---|---|---|---|---|---|
| `limit` | Query | integer | 아니오 | 20 | 한 번에 조회할 알림 수 (1~100) |
| `offset` | Query | integer | 아니오 | 0 | 앞에서 건너뛸 알림 수 (0~9,223,372,036,854,775,807) |
| `unread_only` | Query | boolean | 아니오 | false | true면 읽지 않은 알림만 반환 |

요청 예시:

```http
GET /api/v1/notifications?limit=20&offset=0&unread_only=false
Authorization: Bearer <access_token>
```

읽지 않은 알림만 조회: `GET /api/v1/notifications?unread_only=true`

다음 페이지 조회: `GET /api/v1/notifications?limit=20&offset=20`

### 응답 예시 (200 OK)

```json
{
  "notifications": [
    {
      "notification_id": "11111111-1111-4111-8111-111111111111",
      "is_read": false,
      "title": "관련 기록을 찾았어요",
      "message": "요구사항 정의서.md와 관련된 기록이 있어요.",
      "source_device_id": "22222222-2222-4222-8222-222222222222",
      "created_at": "2026-11-29T10:30:00Z",
      "related_document_count": 2
    }
  ],
  "total_count": 1,
  "unread_count": 1
}
```

### 응답 필드

| 이름 | 타입 | 설명 |
|---|---|---|
| `notifications` | array | 현재 페이지의 알림 목록 |
| `total_count` | integer | 계정 전체 알림 개수 (필터·페이지 적용 전) |
| `unread_count` | integer | 계정 전체 읽지 않은 알림 개수 (페이지 적용 전) |

`notifications` 배열의 각 항목:

| 이름 | 타입 | 설명 |
|---|---|---|
| `notification_id` | string (UUID) | 알림 ID. 상세 조회·읽음 처리에 사용 |
| `is_read` | boolean | 읽었으면 true, 읽지 않았으면 false |
| `title` | string | 알림 제목 |
| `message` | string | 알림 요약 문구 |
| `source_device_id` | string (UUID) 또는 null | 문서 변경을 보고한 기기 ID. 알 수 없으면 null |
| `created_at` | string (date-time) | 알림 생성 시각 |
| `related_document_count` | integer | 해당 알림에 남아 있는 관련 문서 항목 수 |

### 처리 규칙

- 최신 생성 시각부터 정렬하고, 시각이 같으면 알림 ID 내림차순으로 정렬합니다.
- `total_count`, `unread_count`는 페이지의 배열 길이와 다를 수 있습니다. 전체 알림 개수는 `notifications.length`가 아닌 `total_count`를 사용합니다.
- `unread_only=true`여도 `total_count`는 전체 알림 개수를 유지합니다.
- `device_id`는 목록 요청 파라미터가 아닙니다. 기기와 관계없이 동일 계정의 알림 내역을 조회합니다.
- 관련 문서 항목이 모두 삭제된 알림은 목록과 집계에서 제외합니다.
- 저장된 알림이 없으면 아래와 같이 빈 배열을 반환합니다 (200 OK). 필터 또는 페이지 범위 때문에 배열이 비어 있어도 전체 집계 값은 남을 수 있습니다.

```json
{
  "notifications": [],
  "total_count": 0,
  "unread_count": 0
}
```

## 3. 내 알림 상세 조회

**`GET /api/v1/notifications/{notification_id}`**

알림 목록에서 선택한 알림의 기준 문서, 관련 문서 목록 및 각 문서의 연결 이유를 조회합니다.

### 요청 파라미터

| 이름 | 위치 | 타입 | 필수 | 설명 |
|---|---|---|---|---|
| `notification_id` | Path | string (UUID) | 예 | 목록 응답에서 받은 알림 ID |

```http
GET /api/v1/notifications/11111111-1111-4111-8111-111111111111
Authorization: Bearer <access_token>
```

### 응답 예시 (200 OK)

```json
{
  "notification_id": "11111111-1111-4111-8111-111111111111",
  "is_read": false,
  "title": "관련 기록을 찾았어요",
  "message": "요구사항 정의서.md와 관련된 기록이 있어요.",
  "source_device_id": "22222222-2222-4222-8222-222222222222",
  "created_at": "2026-11-29T10:30:00Z",
  "source_document": {
    "document_id": "33333333-3333-4333-8333-333333333333",
    "file_name": "요구사항 정의서.md",
    "version": 2
  },
  "related_documents": [
    {
      "document_id": "44444444-4444-4444-8444-444444444444",
      "file_name": "3차 기획 회의록.md",
      "version": 1,
      "connection_reason": "회의에서 결정한 핵심 기능이 요구사항 정의서에 반영되어 있어요."
    },
    {
      "document_id": "55555555-5555-4555-8555-555555555555",
      "file_name": "사용자 설문 결과.txt",
      "version": 3,
      "connection_reason": "사용자 요구사항의 근거가 되는 설문 내용이 포함되어 있어요."
    }
  ]
}
```

### 응답 필드

| 이름 | 타입 | 설명 |
|---|---|---|
| `notification_id` | string (UUID) | 알림 ID |
| `is_read` | boolean | 읽음 상태 |
| `title` | string | 알림 제목 |
| `message` | string | 알림 요약 문구 |
| `source_device_id` | string (UUID) 또는 null | 문서 변경을 보고한 기기 ID |
| `created_at` | string (date-time) | 알림 생성 시각 |
| `source_document` | object | 알림을 발생시킨 기준 문서 |
| `related_documents` | array | 관련 문서와 각 문서의 연결 이유 |

`source_document`와 `related_documents` 각 항목의 문서 정보:

| 이름 | 타입 | 설명 |
|---|---|---|
| `document_id` | string (UUID) | 문서 ID. 위치 조회·다운로드 요청에 사용 |
| `file_name` | string | 문서 파일명 |
| `version` | integer | 해당 알림이 참조하는 문서 버전 번호 |
| `connection_reason` | string | 기준 문서와의 연결 이유. 관련 문서 항목에만 존재 |

### 처리 규칙

- 알림 하나에 기준 문서 한 개와 여러 관련 문서를 포함할 수 있습니다. 관련 문서마다 연결 이유가 있습니다.
- 상세 조회 자체는 읽음 상태를 변경하지 않습니다.
- 상세 응답에는 `related_document_count`가 없습니다. 관련 문서 개수는 `related_documents.length`로 확인합니다.
- 원문 근거 구절, 공통 주제, 원본 위치는 상세 응답에 직접 포함되지 않습니다.
- `version`은 문서 버전 번호이며 내부 문서 버전 UUID(`document_version_id`)는 반환하지 않습니다.
- 모든 응답 필드는 정의된 스키마의 필수 필드입니다. `source_device_id`는 필드가 존재하되 값이 null일 수 있습니다.

## 4. 내 알림 읽음 처리

**`PATCH /api/v1/notifications/{notification_id}/read`**

선택한 알림의 읽음 상태를 DB에 저장합니다.

### 요청 파라미터

| 이름 | 위치 | 타입 | 필수 | 설명 |
|---|---|---|---|---|
| `notification_id` | Path | string (UUID) | 예 | 읽음 처리할 알림 ID |

요청 본문은 보내지 않습니다.

```http
PATCH /api/v1/notifications/11111111-1111-4111-8111-111111111111/read
Authorization: Bearer <access_token>
```

### 응답 예시 (200 OK)

```json
{
  "notification_id": "11111111-1111-4111-8111-111111111111",
  "is_read": true
}
```

| 이름 | 타입 | 설명 |
|---|---|---|
| `notification_id` | string (UUID) | 읽음 처리한 알림 ID |
| `is_read` | boolean | 처리 결과. 성공 시 true |

### 처리 규칙

- 이미 읽은 알림에 다시 요청해도 성공하며 같은 읽음 상태를 반환합니다.
- 같은 계정의 모든 기기에 적용되는 읽음 상태입니다.
- 응답에는 전체 알림 수나 미확인 알림 수가 포함되지 않습니다. 읽음 처리 후 목록 API를 다시 조회하여 개수를 갱신할 수 있습니다.
- 현재 읽지 않음으로 되돌리는 API와 모두 읽음 전용 API는 없습니다.

## 5. 공통 오류 처리

OpenAPI JSON에 명시된 응답은 200, 422입니다. 아래 401 및 404는 Backend 인증·서비스 코드를 추가로 확인한 실제 처리입니다.

| HTTP 상태 | 의미 | Front 처리 예시 |
|---|---|---|
| 200 | 요청 성공 | 화면 또는 읽음 상태 갱신 |
| 401 | Access Token이 없거나 유효하지 않음, 세션 만료·해제 | 기존 토큰 갱신 또는 재로그인 흐름 사용 |
| 404 | 알림이 없거나 다른 회원 소유, 관련 문서가 모두 삭제됨 (상세·읽음) | 알림 목록 새로고침 |
| 422 | UUID 형식 또는 요청 파라미터 검증 실패 | 요청 값 확인 |

401 응답 예시 (코드 기준):

```json
{
  "detail": "A valid access token is required"
}
```

404 응답 예시 (코드 기준):

```json
{
  "detail": "알림을 찾을 수 없습니다."
}
```

422 응답의 `detail`은 검증 오류 배열입니다 (첨부 OpenAPI의 `HTTPValidationError` 참조).

## 6. Front 화면 연동 가이드 (권장 방식)

아래는 기존 API를 이용하는 연동 제안이며 새로운 API 명세나 확정된 UI 정책이 아닙니다.

| 화면 / 동작 | 사용 API 또는 응답 데이터 |
|---|---|
| 작업실 새 알림 개수 / 사이드바 알림 숫자 | 목록 응답 `unread_count` |
| 전체 알림 개수 | 목록 응답 `total_count` |
| 알림 목록 | `notifications` 배열의 `title`, `message`, `created_at`, `is_read` |
| 읽지 않음 필터 | 목록 요청 `unread_only=true` |
| 상세 보기 | `notification_id`로 상세 API 호출 |
| 기준 문서 | 상세 응답 `source_document` |
| 관련 문서 및 연결 이유 | 상세 응답 `related_documents` 배열을 문서별로 표시 |
| 상세를 열 때 자동 읽음 (팀 협의) | 상세 조회 성공 후 읽음 API 호출, 목록 갱신 |
| 관련 기록 화면 | 목록 및 상세 데이터를 재활용 가능. 집계·중복 표시 기준은 협의 |

### 코코 말풍선 표시

- 알림 내역은 동일 계정의 모든 기기에서 조회합니다.
- 말풍선은 문서 변경을 보고한 PC에서만 표시하는 방향으로 설계했습니다. Front의 현재 `device_id`와 알림의 `source_device_id`를 비교합니다.
- `source_device_id`가 null이면 현재 정책 제안상 알림 내역만 표시하고 말풍선은 띄우지 않습니다.
- `is_read`는 계정 전체의 읽음 상태이며 말풍선 표시 여부가 아닙니다. 기기별로 이미 표시한 `notification_id`를 별도 관리하여 반복 표시를 방지하는 것을 권장합니다.
- 새 알림 조회는 목록 API를 주기적으로 호출하는 방식 등을 협의합니다. 조회 사이에 알림이 여러 페이지로 쌓일 수 있으므로 첫 페이지에만 의존하지 않도록 고려합니다. 현재 실시간 푸시 API는 없습니다.
- 집중 모드의 말풍선 표시 제어, 조회 주기, 앱 재실행 시 처리 기준은 Front와 협의합니다. 실제 변경 보고 기기 ID를 알림 생성까지 전달하는 연동도 남아 있습니다.

### 관련 문서 열기 / 다운로드 (기존 문서 API 활용)

다른 Backend 담당자의 기존 API이며 이번 알림 API 3개의 범위에는 포함되지 않습니다.

| 기능 | API |
|---|---|
| 현재 PC의 문서 위치 조회 | `GET /api/v1/documents/{document_id}/locations/{device_id}` |
| 문서 상세 및 버전 확인 | `GET /api/v1/documents/{document_id}` |
| 원본 다운로드 URL 발급 | `POST /api/v1/documents/{document_id}/download-url` |
| 다운로드 후 기기별 경로 갱신 | `PUT /api/v1/documents/{document_id}/locations/{device_id}` |

문서 위치 조회 시 알림 발생 기기가 아니라 **현재 PC의 기기 ID**를 사용합니다. 반환된 경로에 파일이 실제 존재하는지, 알림이 참조한 버전과 일치하는지 Front에서 확인해야 합니다. 필요하면 문서 상세의 해당 버전 SHA-256과 실제 파일 해시를 비교합니다.

다운로드 URL 발급 시에는 알림 상세 응답의 `document_id`를 경로에 사용하고, 해당 `version`을 JSON 본문에 지정합니다. 버전을 생략하면 서버가 업로드 확인된 최신 버전을 선택하므로 과거 알림의 문서 버전을 열 때는 지정하는 것이 좋습니다.

```http
POST /api/v1/documents/44444444-4444-4444-8444-444444444444/download-url
Authorization: Bearer <access_token>
Content-Type: application/json

{"version": 1}
```

응답의 `download_url`로 R2에서 원본을 받습니다. URL 발급 API에는 Access Token을 보내지만 R2 Presigned URL 자체에 OAuth Access Token을 보내지 않습니다. 기존 문서 API의 전체 요청·응답 형식은 첨부 OpenAPI JSON을 참조합니다.

## 7. 현재 구현 범위 및 협의 사항

### 현재 구현된 사항

- 관련 기록 추천 알림 저장, 목록·상세 조회, 개별 읽음 처리
- 한 알림에 여러 관련 문서 및 연결 이유 저장
- 계정 전체 알림 조회 및 읽음 상태 공유
- 목록 페이지네이션 및 미확인 알림 필터
- 문서 변경 보고 기기 정보 반환
- 서버 DB에서 기준 문서 버전 삭제 시 해당 알림 삭제, 관련 문서 버전 삭제 시 해당 항목 삭제. 관련 항목이 모두 사라진 알림은 조회에서 제외 (빈 알림 행 정리는 후속 작업)

### 아직 연동되지 않았거나 협의할 사항

| 항목 | 현재 상태 |
|---|---|
| 실제 AI 추천 결과 저장 | 내부 저장 기능은 구현됨. AI 탐색 결과 전달 및 문서 분석 완료 후 저장 호출 연동 필요 |
| 알림 생성 API | Front가 호출하는 공개 POST API 없음. Backend 내부 서비스에서 생성 |
| 알림 제목·메시지 | 현재 Backend 조회 시 고정 제목과 기준 문서 파일명으로 생성. AI 생성 및 저장 방식은 협의 예정 |
| 다른 종류의 알림 | 저장·변경·시스템 알림은 현재 미지원 |
| 모두 읽음 | 전용 API 미구현. 필요 여부 및 구현 방식 협의 |
| 관련 문서 화면 | 여러 관련 문서를 문서별 연결 이유와 함께 표시하는 방식 협의 |
| 원문 근거 구절·공통 주제 | 현재 알림 응답에 없음. 필요 여부와 AI 응답 형식 협의 |
| 나중에 보관함 | 미구현 |
| 바로 가기·다운로드 | 기존 문서 API 활용 가능. 알림 화면과 정확한 버전 연결 필요 |
| 집중 모드·말풍선 | Front에서 제어하는 방안 협의. 실제 알림 연동 필요 |
| 파일 삭제·이동·이름 변경 | 로컬 파일 변경 시 서버 삭제 여부는 팀 협의 보류. 알림 API 자체는 R2 파일을 삭제하지 않음 |

## 8. 연동 테스트 체크리스트

실제 AI 자동 추천이 연결되기 전에는 별도 테스트 DB에 샘플 알림을 저장하여 화면 연동을 검증할 수 있습니다. 샘플 데이터는 실제 로그인한 회원과 해당 회원 소유의 문서·기기로 구성합니다.

- [ ] 알림이 없을 때 빈 목록 및 0건 표시
- [ ] 샘플 알림 목록, 제목, 메시지, 시간, 미확인 개수 표시
- [ ] 상세 화면에서 기준 문서와 여러 관련 문서 및 각각의 연결 이유 표시
- [ ] 상세 조회만으로는 읽음 상태가 변하지 않음 확인
- [ ] 읽음 API 호출 후 읽음 표시 및 미확인 개수 갱신
- [ ] 읽지 않음 필터 및 다음 페이지 확인
- [ ] 같은 계정의 다른 PC에서도 전체 알림 내역 조회
- [ ] 현재 PC에서 발생한 새 알림만 말풍선 표시 (기기 식별 연동 후)
- [ ] 동일한 알림의 말풍선 반복 표시 방지 (Front 구현 후)

## 참고 자료

- 함께 전달하는 `2026_11_29_openapi.json`: 전체 Backend API의 요청·응답 스키마
- [알림 Router](https://github.com/wooseok-02/Capstone/blob/backend/backend/app/routers/notifications.py)
- [알림 응답 Schema](https://github.com/wooseok-02/Capstone/blob/backend/backend/app/schemas/notification.py)
- [알림 Service](https://github.com/wooseok-02/Capstone/blob/backend/backend/app/services/notification_service.py)
- [인증 코드](https://github.com/wooseok-02/Capstone/blob/backend/backend/app/core/auth.py)

이 문서는 제공된 OpenAPI JSON과 원격 소스 코드 검토를 기반으로 작성했습니다. 현재 실제 AI 결과 저장 자동 연동과 Front 알림 API 통합 테스트가 완료되었다는 의미는 아닙니다. 연동 가이드 및 협의 항목은 현재 API 계약과 구분하여 확인해 주세요.
