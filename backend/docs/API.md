# Knowledge Pet API 명세서

로그인, 기기 등록, 폴더 지정, 문서 업로드·검색·다운로드, 알림 API의 명세입니다. 소셜 로그인 제공자 설정은 [백엔드 README](../README.md#소셜-로그인-설정)를 참고하세요.

## 공통 규칙

| 항목 | 내용 |
| --- | --- |
| 로컬 Base URL | `http://localhost:8000` |
| 인증 | `/me`와 `/api/v1/*`에 `Authorization: Bearer <access_token>` 필요. `/auth/*`는 필요 없음 |
| 형식 | 요청과 응답 본문은 `application/json`. `/auth/*`의 `302` 응답은 본문 없음 |
| ID | `device_id`, `folder_id`, `scan_id`, `document_id`, `document_version_id`, `chunk_id`, `notification_id`는 UUID. `user_id`는 정수(BIGINT) |
| 시각 | ISO 8601 형식이며 시간대를 포함 |
| 캐시 | 응답에 `Cache-Control: no-store` 포함 |

`user_id`는 요청 본문으로 받지 않고 Access Token에서 꺼냅니다. 로그아웃했거나 만료된 세션의 토큰은 거부합니다.

### 공통 오류

| 상태 | 의미 |
| --- | --- |
| `400` | 로그인 시작 값이 일부만 있음, 소셜 로그인 요청 만료·불일치·취소 |
| `401` | Access Token이 없거나, 유효하지 않거나, 세션이 종료됨. 로그인 코드·Refresh Token이 유효하지 않음. 소셜 인증을 확인할 수 없음 |
| `404` | 대상이 없거나 **다른 계정의 소유**임, 지원하지 않는 소셜 로그인 제공자 |
| `409` | 같은 기기에 이미 등록된 폴더, 업로드가 확인되지 않은 버전 다운로드, 로그인 중 계정 상태 변경 |
| `413` | 업로드 크기 제한 초과 |
| `422` | 요청 형식 또는 경로 검증 실패, 제외된 폴더의 파일 등록 |
| `502` | R2, AI 서버 또는 소셜 로그인 서버 응답 실패 |
| `503` | R2 또는 AI 서버 설정이 비어 있음, 소셜 로그인 설정이 없거나 잘못됨 |

다른 계정의 기기·폴더·문서·알림은 존재 여부가 드러나지 않도록 `403` 대신 `404`로 응답합니다. 검색은 내 문서만 대상으로 하므로 다른 계정의 문서는 결과에 나오지 않습니다.

```json
{ "detail": "폴더를 찾을 수 없습니다." }
```

## API 목록

| 기능 | 메서드 | 경로 | 성공 |
| --- | --- | --- | --- |
| 소셜 로그인 시작 | `GET` | `/auth/{provider}/start` | `302` |
| 소셜 인증 결과 확인 | `GET` | `/auth/{provider}/callback` | `200`(브라우저), `302`(Electron) |
| Electron 로그인 코드 교환 | `POST` | `/auth/exchange` | `200` |
| 로그인 토큰 갱신 | `POST` | `/auth/refresh` | `200` |
| 현재 세션 로그아웃 | `POST` | `/auth/logout` | `204` |
| 내 회원 정보 조회 | `GET` | `/me` | `200` |
| 기기 등록 | `POST` | `/api/v1/devices` | `201` |
| 폴더 등록 | `POST` | `/api/v1/folders` | `201` |
| 폴더 목록 조회 | `GET` | `/api/v1/folders` | `200` |
| 폴더 상세 조회 | `GET` | `/api/v1/folders/{folder_id}` | `200` |
| 제외 폴더 저장 | `PUT` | `/api/v1/folders/{folder_id}/exclusions` | `200` |
| 제외 폴더 조회 | `GET` | `/api/v1/folders/{folder_id}/exclusions` | `200` |
| 재탐색 요청 | `POST` | `/api/v1/folders/{folder_id}/rescan` | `202` |
| 실패한 문서 전체 재시도 | `POST` | `/api/v1/folders/{folder_id}/retry-failed` | `202` |
| 폴더 연결 해제 | `DELETE` | `/api/v1/folders/{folder_id}` | `204` |
| 폴더 내 문서 목록 | `GET` | `/api/v1/folders/{folder_id}/documents` | `200` |
| 문서 등록·업로드 URL | `POST` | `/api/v1/documents` | `201` |
| 원본 업로드 | `PUT` | 응답의 `upload_url` (R2 직접) | `200` |
| 업로드 완료 통지 | `POST` | `/api/v1/documents/{document_id}/upload-complete` | `200` |
| 문서 상세 조회 | `GET` | `/api/v1/documents/{document_id}` | `200` |
| 기기별 문서 경로 조회 | `GET` | `/api/v1/documents/{document_id}/locations/{device_id}` | `200` |
| 기기별 문서 경로 갱신 | `PUT` | `/api/v1/documents/{document_id}/locations/{device_id}` | `200` |
| 다운로드 URL | `POST` | `/api/v1/documents/{document_id}/download-url` | `200` |
| 원본 다운로드 | `GET` | 응답의 `download_url` (R2 직접) | `200` |
| 문서 삭제 | `DELETE` | `/api/v1/documents/{document_id}` | `204` |
| 기록 검색 | `POST` | `/api/v1/search` | `200` |
| 입력 중 폴더·문서 제목 제안 | `GET` | `/api/v1/search/suggestions` | `200` |
| 최근 검색어 조회 | `GET` | `/api/v1/search/history` | `200` |
| 검색 기록 전체 삭제 | `DELETE` | `/api/v1/search/history` | `204` |
| 검색 기록 한 건 삭제 | `DELETE` | `/api/v1/search/history/{id}` | `204` |
| 알림 목록 조회 | `GET` | `/api/v1/notifications` | `200` |
| 알림 상세 조회 | `GET` | `/api/v1/notifications/{notification_id}` | `200` |
| 알림 읽음 처리 | `PATCH` | `/api/v1/notifications/{notification_id}/read` | `200` |
| 알림 삭제 | `DELETE` | `/api/v1/notifications/{notification_id}` | `204` |

## 로그인

### 로그인 흐름

```txt
GET /auth/{provider}/start ─→ 소셜 로그인 ─→ GET /auth/{provider}/callback
  ├ Electron: 302로 앱에 일회용 코드 전달 ─→ POST /auth/exchange ─→ 토큰 발급
  └ 브라우저: 화면에 토큰 JSON 표시 (테스트용)
```

| 항목 | 값 |
| --- | --- |
| 제공자 (`provider`) | `google`, `naver`, `kakao` |
| 소셜 인증을 마쳐야 하는 시간 | 로그인 시작 후 10분 |
| Electron 일회용 코드 | 2분, 한 번만 사용 가능 |
| Access Token | 15분 (`expires_in`: 900) |
| 로그인 세션 | 최초 로그인부터 최대 14일. 토큰을 갱신해도 늘어나지 않음 |

로그인과 회원가입은 구분하지 않습니다. 처음 로그인한 소셜 계정은 자동으로 가입됩니다. 앱에서 구현하는 순서는 [Electron 앱 연결](../README.md#electron-앱-연결)을 참고하세요.

### 소셜 로그인 시작

`GET /auth/{provider}/start`

기본 브라우저에서 엽니다. `fetch`로 호출하는 JSON API가 아닙니다. Electron에서 시작할 때는 쿼리 두 개를 **함께** 보냅니다.

| 쿼리 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `desktop_port` | integer | Electron만 | 앱이 `127.0.0.1`에 열어 둔 포트, 1~65535 |
| `desktop_challenge` | string | Electron만 | 검증값을 SHA-256으로 해시한 뒤 끝의 `=` 없이 Base64URL로 인코딩한 43자 |

응답 `302`, 본문 없음

- `Location`: 선택한 제공자의 로그인 화면 주소
- `Set-Cookie`: `oauth_flow` (10분, HttpOnly)
- **오류:** 쿼리를 하나만 보냄 `400`, 지원하지 않는 제공자 `404`, 쿼리 형식 오류 `422`, 제공자 설정 없음 `503`.

### 소셜 인증 결과 확인

`GET /auth/{provider}/callback`

소셜 인증을 마친 브라우저가 돌아오는 주소입니다. 앱이 직접 호출하지 않습니다.

| 값 | 위치 | 설명 |
| --- | --- | --- |
| `code` | 쿼리 | 소셜 제공자의 인증 코드 |
| `state` | 쿼리 | 시작한 로그인 요청을 확인하는 값 |
| `error` | 쿼리 | 인증 취소 또는 실패 시 전달될 수 있는 값 |
| `oauth_flow` | 쿠키 | 브라우저가 자동으로 전송 |

**브라우저에서 시작한 경우** 응답 `200`

```json
{
  "access_token": "ACCESS_TOKEN",
  "refresh_token": "REFRESH_TOKEN",
  "token_type": "bearer",
  "expires_in": 900
}
```

**Electron에서 시작한 경우** 응답 `302`, 본문 없음. 성공하면 `code`, 취소하면 `error=access_denied`, 실패하면 `error=login_failed`를 전달합니다.

```txt
Location: http://127.0.0.1:51004/oauth/callback?code=ONE_TIME_CODE
```

- `oauth_flow`가 없거나 만료됐거나 `state`가 다르면 시작 방식과 관계없이 `400`입니다.
- 브라우저에서 시작했을 때 취소·실패는 `400`, 소셜 인증 확인 실패는 `401`, 소셜 로그인 서버 연결 실패는 `502`입니다.

### Electron 로그인 코드 교환

`POST /auth/exchange`

앱이 받은 일회용 코드를 로그인 토큰으로 교환합니다.

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `code` | string | O | 앱으로 전달된 일회용 코드 |
| `code_verifier` | string | O | 로그인 시작 때 만들어 보관한 원래 검증값. 43~128자, 영문·숫자·`-`·`.`·`_`·`~` |

```json
{ "code": "ONE_TIME_CODE", "code_verifier": "ORIGINAL_VERIFIER" }
```

응답 `200`

```json
{
  "access_token": "ACCESS_TOKEN",
  "refresh_token": "REFRESH_TOKEN",
  "token_type": "bearer",
  "expires_in": 900
}
```

코드가 만료됐거나 이미 사용됐거나 검증값이 맞지 않으면 `401`입니다.

### 로그인 토큰 갱신

`POST /auth/refresh`

앱을 다시 켰거나 Access Token이 만료됐을 때 호출합니다. 성공하면 **두 토큰 모두** 새 값으로 바꿔 저장합니다.

```json
{ "refresh_token": "REFRESH_TOKEN" }
```

응답 `200`

```json
{
  "access_token": "NEW_ACCESS_TOKEN",
  "refresh_token": "NEW_REFRESH_TOKEN",
  "token_type": "bearer",
  "expires_in": 900
}
```

- 만료·종료됐거나 유효하지 않은 Refresh Token이면 `401`입니다.
- 이미 교체된 Refresh Token을 다시 보내면 `401`이고 **그 세션이 종료**됩니다. 갱신 요청은 한 번에 하나씩 보냅니다.

### 현재 세션 로그아웃

`POST /auth/logout`

보낸 Refresh Token의 세션만 종료합니다. 같은 계정으로 로그인한 다른 기기는 계속 사용할 수 있습니다.

```json
{ "refresh_token": "REFRESH_TOKEN" }
```

응답 `204`, 본문 없음. 이미 종료됐거나 유효하지 않은 토큰이어도 `204`입니다. 종료된 세션의 Access Token은 만료 전이라도 `401`로 거부됩니다.

### 내 회원 정보 조회

`GET /me`

`Authorization: Bearer <access_token>`이 필요합니다. 다시 로그인한 뒤 같은 회원인지는 `id`로 확인합니다.

응답 `200`

```json
{
  "id": 42,
  "provider": "NAVER",
  "nickname": "지식펫",
  "created_at": "2026-11-22T10:00:00+09:00"
}
```

`provider`는 `GOOGLE`, `NAVER`, `KAKAO` 중 하나입니다. `nickname`은 제공자에게서 받지 못하면 `null`입니다.

## 기기

### 기기 등록

`POST /api/v1/devices`

앱 첫 실행 시 호출합니다. Electron은 응답의 `device_id`를 보관해 재사용해야 합니다. 호출할 때마다 새 기기가 만들어집니다.

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `device_name` | string | O | 앞뒤 공백 제거 후 1~100자, 제어 문자 불가 |

```json
{ "device_name": "내 노트북" }
```

응답 `201`

```json
{
  "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
  "device_name": "내 노트북",
  "created_at": "2026-11-23T06:00:00Z"
}
```

## 폴더

### 폴더 등록

`POST /api/v1/folders`

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `device_id` | UUID | O | 내 기기 ID |
| `folder_name` | string | O | 앞뒤 공백 제거 후 1~255자, 제어 문자 불가 |
| `local_path` | string | O | 해당 기기의 폴더 루트 절대 경로, 최대 4096자 |

```json
{
  "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
  "folder_name": "notes",
  "local_path": "C:\\Users\\me\\Documents\\notes"
}
```

응답 `201`

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "folder_name": "notes",
  "status": "registered",
  "created_at": "2026-11-23T06:01:00Z"
}
```

같은 기기에 같은 폴더가 있으면 `409`와 기존 `folder_id`를 반환합니다. Windows 경로는 대소문자, 구분자(`/`, `\`), 끝의 구분자 차이를 같은 경로로 봅니다. macOS·Linux 경로는 대소문자를 구분합니다.

```json
{
  "detail": {
    "message": "이 기기에 이미 등록된 폴더입니다.",
    "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a"
  }
}
```

### 폴더 목록 조회

`GET /api/v1/folders`

연결 해제되지 않은 내 폴더를 최근 등록 순으로 반환합니다.

```json
{
  "folders": [
    {
      "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
      "folder_name": "notes",
      "status": "registered",
      "created_at": "2026-11-23T06:01:00Z"
    }
  ]
}
```

### 폴더 상세 조회

`GET /api/v1/folders/{folder_id}`

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "folder_name": "notes",
  "status": "registered",
  "created_at": "2026-11-23T06:01:00Z",
  "locations": [
    {
      "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
      "local_path": "C:\\Users\\me\\Documents\\notes",
      "last_seen_at": "2026-11-23T06:01:00Z"
    }
  ],
  "excluded_paths": [".git", "node_modules", "study/개인자료"]
}
```

### 제외 폴더 저장

`PUT /api/v1/folders/{folder_id}/exclusions`

목록 **전체를 교체**합니다. 빈 배열을 보내면 제외 설정을 모두 해제합니다. 임베딩 이후에도 변경할 수 있으며, 이미 업로드된 원본과 벡터는 이 API가 삭제하지 않습니다.

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `excluded_paths` | string[] | O | 폴더 루트 기준 상대 경로, 최대 1000개, 각 1024자 이하 |

```json
{ "excluded_paths": ["study/개인자료", "node_modules", ".git"] }
```

응답 `200`. 경로는 문자 코드 순으로 정렬되어 반환됩니다. `.git`처럼 기호로 시작하는 경로가 앞에 옵니다.

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "excluded_paths": [".git", "node_modules", "study/개인자료"],
  "status": "saved"
}
```

경로 검증 규칙은 다음과 같습니다. 하나라도 어긋나면 목록 전체를 `422`로 거부합니다.

- `\`는 `/`로 바꿔 저장하고, 중복 경로는 하나로 합칩니다.
- 빈 값, 절대 경로(`/a`, `C:\a`), 빈 폴더 이름(`a//b`, `a/`)을 거부합니다.
- `.`, `..` 경로 조각을 거부합니다.
- 제어 문자, 보이지 않는 서식 문자, `< > : " | ? *`를 거부합니다.
- 공백이나 점으로 끝나는 폴더 이름과 Windows 예약 이름(`CON`, `NUL`, `COM1` 등)을 거부합니다.

Electron은 파일 경로가 제외 경로와 같거나 `제외 경로/`로 시작하면 업로드 전에 제외합니다.

### 제외 폴더 조회

`GET /api/v1/folders/{folder_id}/exclusions`

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "excluded_paths": [".git", "node_modules", "study/개인자료"]
}
```

### 재탐색 요청

`POST /api/v1/folders/{folder_id}/rescan`

재탐색 식별자만 발급합니다. 실제 디스크 탐색은 Electron이 수행합니다. 폴더가 해당 기기에 연결되어 있지 않으면 `404`를 반환합니다.

```json
{ "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11" }
```

응답 `202`

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "scan_id": "c2a7d7a0-1a53-4f0e-9a51-7f6f8f1f2e3d",
  "status": "awaiting_client_scan"
}
```

`scan_id`는 아직 DB에 저장되지 않습니다. 재탐색 결과 제출 방식이 정해지면 연결합니다.

### 폴더 연결 해제

`DELETE /api/v1/folders/{folder_id}`

모든 기기와의 연결을 해제하고 `204`를 반환합니다. 기기별 폴더 경로(`folder_locations`)와 문서 경로(`document_locations`)는 삭제하고, 폴더는 `disconnected` 상태로 바꿉니다. 제외 규칙, 문서·버전·청크, R2 원본은 삭제하지 않고 보존합니다. 해제한 폴더는 조회·검색되지 않으며, 같은 경로를 다시 등록하면 새 `folder_id`가 발급됩니다.

### 폴더 내 문서 목록

`GET /api/v1/folders/{folder_id}/documents?limit=100&offset=0`

폴더의 문서를 경로의 문자 코드 순으로 반환합니다. `limit`은 1~500(기본 100), `offset`은 0 이상입니다. `status`와 `error_code`는 최신 버전의 값입니다. `error_code`는 실패(`upload_failed`, `processing_failed`)일 때만 값이 있고 나머지는 `null`입니다. 저장 결과 화면의 실패 목록에 씁니다.

응답 `200`

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "documents": [
    {
      "document_id": "5d2e8c1a-2b7f-4f3a-9c61-1e0d3a4b5c6d",
      "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
      "relative_path": "study/운영체제/프로세스.md",
      "file_name": "프로세스.md",
      "latest_version": 1,
      "status": "ready",
      "error_code": null,
      "created_at": "2026-11-24T06:00:00Z"
    }
  ]
}
```

### 실패한 문서 전체 재시도

`POST /api/v1/folders/{folder_id}/retry-failed`

요청 본문은 없습니다. 폴더 안 문서의 **최신 버전**만 대상으로 하며, 제외 경로의 문서는 빠집니다.

응답 `202`

```json
{
  "folder_id": "9b1d2f64-...",
  "reprocessing": [
    { "document_id": "5d2e8c1a-...", "relative_path": "study/운영체제/프로세스.md", "version": 1, "status": "processing", "error_code": "AI_UNREACHABLE" }
  ],
  "reupload_required": [
    { "document_id": "7a3f9b20-...", "relative_path": "study/네트워크.md", "version": 2, "status": "upload_failed", "error_code": "OBJECT_NOT_FOUND" }
  ]
}
```

| 응답 | 대상 상태 | 다음 처리 |
| --- | --- | --- |
| `reprocessing` | `processing_failed` | 서버가 `processing`으로 바꾸고, 응답 후 하나씩 다시 분석합니다. 결과는 폴더 내 문서 목록으로 확인합니다. |
| `reupload_required` | `upload_failed`, `upload_pending` | 서버는 상태를 바꾸지 않습니다. 앱이 현재 파일로 문서 등록(`POST /api/v1/documents`)부터 다시 진행합니다. `upload_pending`은 업로드 중인 파일일 수 있으므로 앱이 처리 중인 파일은 건너뜁니다. |

- `error_code`는 재시도 **전**의 실패 원인입니다.
- 실패한 문서가 없으면 두 목록이 모두 비어 있습니다. 다시 요청해도 이미 `processing`인 문서는 중복해서 시작하지 않습니다.
- 문서 등록 요청 자체가 실패한 파일은 서버에 기록이 없어 포함되지 않습니다. 앱이 기억한 실패 목록과 합쳐 처리해야 합니다.
- 지원하지 않는 형식처럼 다시 해도 실패하는 문서를 구분하지 못해 함께 재시도합니다.
- 없는 폴더, 다른 계정의 폴더, 연결 해제된 폴더는 `404`입니다. 분석 실패 문서가 있는데 AI 서버가 설정되지 않았으면 아무것도 바꾸지 않고 `503`을 반환합니다.

## 문서

### 처리 흐름

```txt
POST /documents ─→ PUT upload_url (R2) ─→ POST upload-complete ─→ (AI 분석) ─→ GET /documents/{id}로 상태 확인
```

버전 상태는 다음 순서로 바뀝니다. `registered`는 예약된 값이며 현재 등록 즉시 `upload_pending`이 됩니다.

```txt
upload_pending → uploaded → processing → ready
       ↘ upload_failed          ↘ processing_failed
```

| 상태 | 의미 | 앱이 할 일 |
| --- | --- | --- |
| `upload_pending` | 업로드 URL 발급됨 | `upload_url`로 PUT 후 `upload-complete` |
| `upload_failed` | 객체가 없거나 크기가 다름 | `POST /documents`를 다시 보내 새 URL을 받아 재업로드 |
| `uploaded` | 업로드 확인됨, AI 서버 미설정 | AI 설정 후 `upload-complete`를 다시 보내면 분석 시작 |
| `processing` | AI 분석 중이거나 차례를 기다리는 중 (청크 저장·알림 생성 포함) | 상태 조회 |
| `ready` | 검색 가능 | 없음 |
| `processing_failed` | 분석 실패 (`error_code` 참고) | `upload-complete`를 다시 보내면 재처리. 폴더 전체는 `retry-failed` |

R2 업로드·다운로드 URL은 응답으로만 주고 DB나 로그에 남기지 않습니다. DB에는 `object_key`만 저장합니다.

### 문서 등록·업로드 URL 발급

`POST /api/v1/documents`

제외 규칙을 적용해 포함하기로 한 파일마다 호출합니다. 폴더가 해당 기기에 연결되어 있어야 합니다.

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `folder_id` | UUID | O | 내 폴더 |
| `device_id` | UUID | O | 파일이 있는 내 기기 |
| `relative_path` | string | O | 폴더 루트 기준 경로. `\`는 `/`로, 한글은 NFC로 바뀜. 검증 규칙은 제외 경로와 같음 |
| `file_name` | string | O | `relative_path`의 마지막 이름과 같아야 함 |
| `file_size` | integer | O | byte. `MAX_UPLOAD_BYTES`(기본 100MB) 이하 |
| `modified_at` | string | | 파일 수정 시각 |
| `sha256` | string | O | 64자리 16진수 |

```json
{
  "folder_id": "9b1d2f64-52c1-4c7e-8a43-6f1e2d3c4b5a",
  "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
  "relative_path": "study/운영체제/프로세스.md",
  "file_name": "프로세스.md",
  "file_size": 1024,
  "modified_at": "2026-11-19T09:00:00+09:00",
  "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
}
```

응답 `201`

```json
{
  "document_id": "5d2e8c1a-2b7f-4f3a-9c61-1e0d3a4b5c6d",
  "document_version_id": "0e5c7a1b-4d2f-4b8e-9a3c-2f1e0d9c8b7a",
  "version": 1,
  "object_key": "12/5d2e8c1a-2b7f-4f3a-9c61-1e0d3a4b5c6d/v1.md",
  "status": "upload_pending",
  "upload_url": "https://<계정ID>.r2.cloudflarestorage.com/<버킷>/<object_key>?X-Amz-...",
  "upload_headers": { "Content-Type": "text/markdown" },
  "expires_in": 1800
}
```

- **원본 업로드:** `PUT {upload_url}`에 파일 바이트를 보냅니다. `upload_headers`의 헤더를 **그대로** 보내야 합니다. `Content-Type`이 서명에 포함되어 다르면 R2가 거부합니다.
- **같은 파일 재요청 (멱등성):** 최신 버전과 `sha256`·`file_size`가 같으면 새 버전을 만들지 않고 기존 버전을 돌려줍니다. 아직 업로드 전이면 새 URL을, 이미 올라간 버전이면 `upload_url: null`을 줍니다.
- **내용 변경:** 해시가 다르면 같은 `document_id`에 `version`이 1 늘어납니다.
- **기기별 경로:** 등록 시 `폴더 루트 경로 + relative_path`를 그 기기의 문서 경로로 기록합니다.
- **오류:** 폴더가 그 기기에 연결되지 않음 `404`, 제외된 폴더 안의 파일 `422`, 크기 초과 `413`, R2 미설정 `503`.
- `object_key`에는 파일 이름 대신 확장자만 넣습니다.

### 업로드 완료 통지

`POST /api/v1/documents/{document_id}/upload-complete`

```json
{ "version": 1 }
```

서버가 R2에 객체가 있고 크기가 `file_size`와 같은지 확인합니다. 통과하면 응답 후 AI 분석을 시작합니다. 같은 통지를 여러 번 보내도 결과가 같습니다.

응답 `200`

```json
{ "document_id": "5d2e8c1a-...", "version": 1, "status": "processing", "error_code": null }
```

검증에 실패해도 `200`으로 `status: "upload_failed"`와 `error_code`(`OBJECT_NOT_FOUND`, `SIZE_MISMATCH`)를 돌려줍니다.

### 문서 상세 조회

`GET /api/v1/documents/{document_id}`

업로드 후 분석 진행 상태를 확인할 때 씁니다. `versions`는 최신 버전부터 옵니다.

```json
{
  "document_id": "5d2e8c1a-...",
  "folder_id": "9b1d2f64-...",
  "relative_path": "study/운영체제/프로세스.md",
  "file_name": "프로세스.md",
  "latest_version": 1,
  "status": "ready",
  "error_code": null,
  "created_at": "2026-11-24T06:00:00Z",
  "versions": [
    {
      "version": 1, "status": "ready", "file_size": 1024, "sha256": "9f86...",
      "error_code": null, "created_at": "...", "uploaded_at": "...", "processed_at": "..."
    }
  ]
}
```

`error_code` 값은 다음과 같습니다.

| 코드 | 원인 |
| --- | --- |
| `AI_PROCESSING_FAILED` | AI가 `status: "failed"`만 보냄. 현재 AI 서버의 실패는 모두 이 값 (예: `.hwp` 미지원) |
| `EXTRACTION_FAILED`, `DOWNLOAD_FAILED`, `EMBEDDING_API_ERROR`, `EMPTY_TEXT` | AI가 `error_code`를 보낸 경우 그대로 저장 (노션 설계의 후보 값) |
| `AI_UNREACHABLE`, `AI_HTTP_<상태>` | AI 서버에 연결하지 못함, AI 서버가 200이 아닌 응답 |
| `AI_TIMEOUT` | 문서 하나 처리가 `AI_TIMEOUT_SECONDS`(기본 300초) 안에 끝나지 않음. Modal이 150초마다 보내는 303(결과 주소)은 이 시간 안에서 따라감 |
| `AI_INVALID_REDIRECT` | AI가 다른 호스트로 리다이렉트함. Modal 토큰 유출 방지를 위해 따라가지 않음 |
| `AI_INVALID_RESPONSE`, `AI_INVALID_CHUNKS`, `AI_VERSION_MISMATCH` | AI 응답 형식 검증 실패 |
| `STORE_FAILED`, `PROCESSING_ERROR` | 백엔드에서 청크 저장 또는 처리 중 오류 |

### 기기별 문서 경로 조회

`GET /api/v1/documents/{document_id}/locations/{device_id}`

서버가 **마지막으로 기록한** 경로입니다. 실제로 파일이 있는지는 Electron이 확인합니다. 기록이 없으면 `404`입니다.

```json
{
  "document_id": "5d2e8c1a-...",
  "device_id": "3f0c6f0e-...",
  "local_path": "D:\\Test_Docs\\study\\운영체제\\프로세스.md",
  "version": 1,
  "sha256": "9f86...",
  "last_verified_at": "2026-11-24T06:00:00Z"
}
```

### 기기별 문서 경로 갱신

`PUT /api/v1/documents/{document_id}/locations/{device_id}`

다운로드 후 저장한 위치나 확인한 위치를 기록합니다. `local_path`는 폴더 등록과 같은 절대 경로 규칙을 따릅니다. 없는 `version`이면 `404`입니다.

```json
{ "local_path": "D:\\다운로드\\프로세스.md", "version": 1, "sha256": "9f86..." }
```

응답 `200`

```json
{ "document_id": "5d2e8c1a-...", "device_id": "3f0c6f0e-...", "status": "updated" }
```

### 다운로드 URL 발급

`POST /api/v1/documents/{document_id}/download-url`

```json
{ "version": 1 }
```

`version`을 생략(`{}`)하면 업로드가 확인된 최신 버전입니다. 업로드가 확인되지 않은 버전은 `409`입니다.

```json
{
  "document_id": "5d2e8c1a-...",
  "version": 1,
  "file_name": "프로세스.md",
  "download_url": "https://<계정ID>.r2.cloudflarestorage.com/...?X-Amz-...",
  "expires_in": 1800
}
```

Electron이 `GET {download_url}`로 받아 저장하고 해시를 확인한 뒤 경로를 갱신합니다.

### 문서 삭제

`DELETE /api/v1/documents/{document_id}`

문서와 모든 버전, 청크, 기기별 문서 경로를 DB에서 지우고 R2 원본도 지운 뒤 `204`를 반환합니다. 본문은 없습니다. 되돌릴 수 없습니다.

로컬 파일의 삭제·이동·이름 변경은 모두 **다른 문서**로 봅니다(팀 결정, 2026-11-25).

| 로컬 변화 | Electron 처리 |
| --- | --- |
| 삭제 | 기존 `document_id`로 `DELETE` |
| 이동·이름 변경 | 기존 `document_id`로 `DELETE` → 새 경로로 `POST /documents`부터 다시 업로드 (새 `document_id`, `version` 1) |

- 기존 `document_id`는 `GET /folders/{folder_id}/documents`의 `relative_path`로 찾을 수 있습니다.
- R2는 `{user_id}/{document_id}/` 아래 객체를 모두 지웁니다. 재업로드 중 남은 객체도 함께 정리됩니다.
- R2 삭제가 실패하면 `502`이고 DB는 그대로입니다. 같은 요청을 다시 보내면 남은 객체부터 이어서 지웁니다.
- 다른 계정의 문서나 이미 지운 문서는 `404`입니다.
- 이 문서가 기준인 알림은 함께 삭제되고, 관련 문서로 포함된 알림에서는 해당 항목만 삭제됩니다. 관련 항목이 하나도 남지 않은 알림은 조회되지 않습니다.
- 분석 중(`processing`)인 문서를 지우면 AI가 저장한 청크도 함께 삭제되고, 알림은 저장하지 않습니다.
- 삭제 후에도 이전에 발급된 `upload_url`(최대 30분)로 올리면 R2에 객체가 남을 수 있습니다. 삭제한 문서의 URL은 더 쓰지 않아야 합니다.

## 검색

검색 API는 AI 담당과 합의한 `search-openapi.yaml` 계약 초안을 따릅니다. 프론트는 백엔드만 호출하고, 백엔드는 검색 요청마다 AI `POST /search`를 한 번 호출합니다. AI가 검색어 임베딩, 검색, 근거 원문 선택, 추천 이유 작성을 모두 맡습니다.

**검색 범위(`scope`)** 는 검색, 제안 API에서 같은 뜻입니다.

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `folder_id` | uuid | O | 내 등록 폴더 ID |
| `directory` | string | | 등록 폴더 기준 상대 디렉터리. 구분자는 `/`(`\`는 `/`로 바뀜). **하위 폴더까지 포함**합니다. 생략하면 폴더 전체 |

- `scope`를 생략하면 내 문서 전체를 검색합니다.
- `directory`가 비었거나, 절대 경로(`/…`, `C:…`)이거나, `.`·`..`가 있으면 `422`입니다.
- 내 등록 폴더가 아니거나(다른 계정, 연결 해제), `directory` 아래에 제외되지 않은 문서가 하나도 없으면 `404`입니다. 없는 디렉터리와 제외한 디렉터리는 구분하지 않습니다.

### 기록 검색

`POST /api/v1/search`

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `query` | string | O | 앞뒤 공백을 지운 뒤 1~2000자 |
| `scope` | object | | 위의 검색 범위 |

```json
{ "query": "예산 변화", "scope": { "folder_id": "22222222-...", "directory": "재무" } }
```

응답 `200` (관련도순, 최대 10개. 근거를 설명할 수 있는 문서가 없으면 빈 배열)

```json
{
  "results": [
    {
      "document_id": "11111111-...",
      "version": 1,
      "file_name": "2026년재무.pdf",
      "display_path": "캡스톤/재무/2026년재무.pdf",
      "evidence_text": "2026년 예산은 전년 대비 10% 증가했다.",
      "recommendation_reason": "전년 대비 예산이 얼마나 늘었는지 확인할 수 있어요."
    }
  ]
}
```

처리 순서:

1. 검색 범위를 검증합니다.
2. AI에 검색어, 사용자 ID, 범위를 한 번 보냅니다. AI를 기다리는 동안 DB 연결은 잡지 않습니다.
3. AI 결과를 다시 확인합니다. **내 등록 폴더의 문서이고, 범위 안이고, 제외 경로 밖이고, `version`이 그 문서의 최신 `ready` 버전**인 결과만 남기고 나머지는 뺍니다(같은 문서가 두 번 오면 앞의 것만). 빠진 결과가 있으면 개수만 로그에 남깁니다.
4. `file_name`, `display_path`(등록 폴더 이름 + `/` + 폴더 기준 경로. 기기의 절대 경로가 아님)를 붙입니다.
5. 최근 검색어를 갱신합니다. 결과가 0건이어도 기록합니다. 검색이 실패하면 기록하지 않습니다.

- 원본 열기 여부는 앱의 기기별 파일 확인 기능으로 판단합니다. 다운로드는 [다운로드 URL 발급](#다운로드-url-발급)에 결과의 `version`을 보냅니다.

| 상태 | 원인 |
| --- | --- |
| `401` | 로그인 세션이 없거나 유효하지 않음 |
| `404` | 선택할 수 있는 폴더 범위가 아님 |
| `422` | 검색어나 범위 형식 오류 |
| `429` | AI 호출 제한. AI가 `Retry-After`를 보내면 그대로 전달 |
| `502` | AI 응답이 계약과 다름(200인데 형식 오류, AI가 `401`·`404`·`422` 응답). Modal 인증값이나 계약을 확인해야 함 |
| `503` | AI 미설정(`AI_SEARCH_URL`·Modal 토큰 없음), 연결 실패, 시간 초과(`AI_SEARCH_TIMEOUT_SECONDS`, 기본 30초), AI `5xx`. 부분 결과는 보내지 않음 |

### 입력 중 폴더·문서 제목 제안

`GET /api/v1/search/suggestions?q=재무&folder_id=...&directory=...`

| 쿼리 | 필수 | 설명 |
| --- | --- | --- |
| `q` | O | 입력 중인 문자열. 앞뒤 공백을 지운 뒤 1~2000자 |
| `folder_id` | | 이미 고른 범위의 폴더 |
| `directory` | | 이미 고른 범위의 디렉터리. `folder_id` 없이 보내면 `422` |

응답 `200`

```json
{
  "suggestions": [
    { "kind": "folder", "text": "재무팀", "scope": { "folder_id": "22222222-..." } },
    { "kind": "folder", "text": "재무", "scope": { "folder_id": "22222222-...", "directory": "재무" } },
    { "kind": "document", "text": "2026년재무.pdf" }
  ]
}
```

- 이름에 `q`가 **들어 있는**(대소문자 무시) 항목을 찾습니다. `%`, `_`도 글자 그대로 비교합니다. 문서 본문은 보지 않습니다.
- 대상은 검색할 수 있는 것만입니다: 내 등록 폴더, 제외 경로 밖, `ready` 버전이 있는 문서. 디렉터리는 그런 문서의 경로에서 뽑습니다.
- `kind: "folder"`: 범위가 없으면 등록 폴더 이름과 하위 디렉터리 이름을, 범위가 있으면 그 범위보다 **아래** 디렉터리만 돌려줍니다. `text`는 마지막 이름이고, 고르면 `scope`를 검색 범위로 씁니다. 폴더 전체면 `scope`에 `directory`가 없습니다. 최대 10개입니다.
- `kind: "document"`: 범위 안의 문서 제목(파일 이름)입니다. 같은 제목은 한 번만 나옵니다. 고르면 `text`를 검색어로 씁니다. 최대 10개입니다.
- 앞에서 일치하는 이름, 짧은 이름 순으로 정렬합니다. 일치하는 것이 없으면 빈 배열입니다.
- 범위 오류는 [검색 범위](#검색)와 같이 `404`·`422`입니다.

### 최근 검색어 조회

`GET /api/v1/search/history`

응답 `200` (최신순, 최대 10개. 같은 계정이면 모든 기기에서 같은 목록)

```json
{ "recent_searches": [ { "id": "44444444-...", "query": "예산 변화", "searched_at": "2026-12-16T06:00:00Z" } ] }
```

- 검색어는 개인정보일 수 있어 **사용자별 최근 10개만 저장**합니다. 검색할 때마다 오래된 것을 지웁니다. 같은 검색어는 한 행만 두고 시각만 최신으로 올립니다. 자동 만료는 없습니다.

### 검색 기록 삭제

- `DELETE /api/v1/search/history`: 내 검색 기록을 모두 지우고 `204`를 반환합니다.
- `DELETE /api/v1/search/history/{id}`: 한 건을 지우고 `204`를 반환합니다. 내 계정에 없는 ID면 `404`, UUID 형식이 아니면 `422`입니다.

## 알림

기준 문서와 관련된 문서를 찾았을 때의 알림을 조회합니다.

- **생성 방식:** AI 서버가 `/upload` 처리 중 같은 사용자의 관련 문서를 찾아 응답의 `notification`으로 돌려주면, 백엔드가 문서를 `ready`로 바꾼 뒤 알림을 저장합니다([백엔드 ↔ AI 서버](#백엔드--ai-서버)). 알림 생성용 HTTP API는 없습니다.
- **조회 범위:** 어느 기기에서 요청해도 내 계정의 전체 알림을 조회합니다. `source_device_id`는 문서 변경을 보고한 기기이며 조회 조건이 아닙니다.
- **중복 방지:** 기준 문서 버전 하나에 알림은 하나입니다. 같은 알림 안에서 관련 문서 버전도 중복되지 않습니다.
- **숨김 조건:** 관련 문서 항목이 하나도 없는 알림은 목록과 개수에서 빠지고, 상세 조회와 읽음 처리는 `404`입니다.
- **신규 알림 저장:** `title`과 펫 말풍선에 표시할 `bubble_message`는 필수입니다. 관련 문서 항목마다 `connection_reason`, `source_excerpt`, `related_excerpt`도 필수입니다. 이 값들이 누락되거나 `null`, 빈 문자열, 공백만 있는 문자열이면 입력 검증에 실패합니다. `related_documents`가 빈 배열인 정상 결과는 알림을 저장하지 않습니다.
- **문서 관계 유형:** 새 알림의 관련 문서마다 `relationship_type`이 필수입니다. `conflict`(충돌), `similar`(유사), `duplicate`(반복)만 허용합니다. 값을 빼거나 `null`을 보내면 입력 검증에 실패합니다.
- **기존 알림 조회:** DB에 제목, 말풍선 문구, 근거 구절 또는 관계 유형이 `NULL`로 저장되어 있으면 해당 응답 필드에 `null`을 그대로 반환합니다.

### 알림 목록 조회

`GET /api/v1/notifications?limit=20&offset=0&unread_only=true`

생성 시각의 최신순이며, 시각이 같으면 `notification_id` 내림차순입니다.

| 쿼리 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `limit` | integer | | 한 번에 조회할 알림 수. 1~100, 기본 20 |
| `offset` | integer | | 정렬된 목록에서 건너뛸 알림 수. 0 이상, 기본 0 |
| `unread_only` | boolean | | `true`면 읽지 않은 알림만 반환, 기본 `false` |

응답 `200`

```json
{
  "notifications": [
    {
      "notification_id": "4c8a1e2b-6d3f-4a7c-9b5e-0f1d2c3b4a59",
      "is_read": false,
      "title": "프로세스 스케줄링 관련 기록",
      "bubble_message": "이전에 정리한 CPU 스케줄링 과제가 있어요.",
      "source_device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
      "created_at": "2026-11-29T06:00:00Z",
      "related_document_count": 1
    }
  ],
  "total_count": 3,
  "unread_count": 1
}
```

- `total_count`는 읽은 알림을 포함한 전체 수이고, `unread_count`는 안 읽은 알림 수입니다. 둘 다 관련 문서가 남아 있는 계정 전체 알림에서 `unread_only`와 페이지 범위를 적용하기 **전**에 계산합니다. 위 예시는 전체 3개 중 안 읽은 알림 1개를 조회한 경우입니다.
- `source_device_id`는 기기를 모르거나 기기가 삭제되면 `null`입니다. 앱은 이 값을 현재 기기의 ID와 비교해 말풍선을 표시할 기기를 판단합니다. `is_read`는 사용자가 알림을 읽었는지 나타냅니다.
- `related_document_count`는 알림에 남아 있는 관련 문서 항목 수입니다.

### 알림 상세 조회

`GET /api/v1/notifications/{notification_id}`

목록에서 받은 `notification_id`(UUID)를 경로에 넣습니다. 기준 문서와 관련 문서, 각 관련 문서의 연결 이유와 근거 구절을 반환합니다. 상세 조회만으로는 읽음 상태가 바뀌지 않습니다.

응답 `200`

```json
{
  "notification_id": "4c8a1e2b-6d3f-4a7c-9b5e-0f1d2c3b4a59",
  "is_read": false,
  "title": "프로세스 스케줄링 관련 기록",
  "bubble_message": "이전에 정리한 CPU 스케줄링 과제가 있어요.",
  "source_device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
  "created_at": "2026-11-29T06:00:00Z",
  "source_document": {
    "document_id": "5d2e8c1a-2b7f-4f3a-9c61-1e0d3a4b5c6d",
    "file_name": "프로세스.md",
    "version": 1,
    "locations": [
      {
        "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
        "device_name": "내 노트북",
        "local_path": "C:/Documents/프로세스.md",
        "version": 2
      }
    ]
  },
  "related_documents": [
    {
      "document_id": "8e7d6c5b-4a39-4281-9706-5f4e3d2c1b0a",
      "file_name": "운영체제 과제.md",
      "version": 3,
      "locations": [
        {
          "device_id": "3f0c6f0e-7f43-4a56-9f55-0a4f3f1f8a11",
          "device_name": "내 노트북",
          "local_path": "C:/Documents/운영체제 과제.md",
          "version": 3
        },
        {
          "device_id": "b217ec7d-188e-4688-8440-0d8f541147ee",
          "device_name": "집 데스크톱",
          "local_path": "D:/과제/운영체제 과제.md",
          "version": null
        }
      ],
      "relationship_type": "similar",
      "connection_reason": "두 문서 모두 라운드 로빈 스케줄링을 설명해요.",
      "source_excerpt": "프로세스마다 일정한 실행 시간을 배정한다.",
      "related_excerpt": "각 작업은 정해진 시간만큼 CPU를 사용한다."
    }
  ]
}
```

- 다운로드 URL을 발급할 때는 경로에 `document_id`, 요청 본문에 `version`을 지정합니다. 기기별 문서 경로를 조회할 때는 `document_id`와 현재 PC의 `device_id`를 사용합니다.
- `version`은 알림을 만들 때 연결한 버전이며 최신 버전이 아닐 수 있습니다.
- 기준 문서와 각 관련 문서의 `locations`는 내 계정에 현재 등록된 기기별 위치입니다. 기기 이름(`device_name`) 오름차순, 이름이 같으면 기기 ID(`device_id`) 오름차순입니다. 폴더 연결 해제 등으로 위치가 없으면 `[]`를 반환합니다.
- `device_name`은 현재 이름이고 `local_path`는 마지막으로 기록한 로컬 절대 경로입니다. 알림 발생 당시의 위치나 실제 파일 존재를 보장하지 않습니다.
- `source_device_id`는 문서 변경을 보고한 기기의 ID입니다. 상세 조회 시 발생 기기 정보가 없거나 기기가 삭제되었거나 다른 회원 소유인 경우 `null`을 반환합니다.
- `locations[].version`은 해당 기기에 기록된 버전입니다. 문서의 `version`과 달라도 표시하며 모르면 `null`입니다. 예시의 기준 문서는 노트북에 2번 버전이 기록돼 있어도 다운로드할 때는 1번 버전을 요청합니다. 로컬 파일을 열 때는 앱이 현재 기기의 파일 존재 여부와 버전, 해시를 확인합니다.
- 인증이 없거나 유효하지 않으면 `401`입니다. 기준 문서나 관련 문서 중 하나라도 다른 회원 소유이면 상세 전체가 `404`입니다. 내 문서에 잘못 연결된 다른 회원의 기기 위치는 제외합니다.
- `source_excerpt`는 기준 문서, `related_excerpt`는 해당 관련 문서에서 가져온 근거 구절입니다.
- `relationship_type`은 관련 문서마다 반환합니다. 알림 목록과 읽음 처리의 응답 형식은 동일합니다.
- `related_documents`의 순서는 유사도 순이 아닙니다.
- 알림이 없거나 다른 계정의 소유이거나 관련 문서가 모두 삭제됐으면 `404`입니다. `notification_id`가 UUID 형식이 아니면 `422`입니다.

### 알림 읽음 처리

`PATCH /api/v1/notifications/{notification_id}/read`

사용자가 알림을 확인했을 때 `notification_id`(UUID)를 경로에 넣어 요청합니다. 본문은 없습니다. 이미 읽은 알림에 다시 요청해도 `is_read: true`를 반환합니다. 대상 알림과 UUID 형식에 대한 오류는 상세 조회와 같습니다.

응답 `200`

```json
{ "notification_id": "4c8a1e2b-6d3f-4a7c-9b5e-0f1d2c3b4a59", "is_read": true }
```

### 알림 삭제

`DELETE /api/v1/notifications/{notification_id}`

Bearer Access Token으로 인증하고 경로에 알림 ID(UUID)를 넣습니다. 요청 본문은 없습니다. 여러 알림을 선택하면 ID마다 한 건씩 요청합니다.

응답 `204 No Content` (본문 없음)

- 내 계정의 알림 한 건과 연결된 알림 항목을 영구 삭제합니다. 문서, 버전, 청크, 임베딩, 파일 위치와 원본 파일은 유지됩니다.
- 모든 기기에서 다음 조회부터 해당 알림이 목록과 전체 개수에서 빠집니다. 읽지 않은 알림을 삭제하면 읽지 않은 개수도 줄어듭니다.
- 인증 실패는 `401`, 존재하지 않거나 이미 삭제했거나 다른 회원 소유인 알림은 `404`, 잘못된 UUID 형식은 `422`입니다.

## 백엔드 ↔ AI 서버

AI 서버는 백엔드만 호출하며 Modal 프록시 인증 헤더 `Modal-Key: <AI_MODAL_KEY>`, `Modal-Secret: <AI_MODAL_SECRET>`으로 인증합니다. 인증이 틀리면 Modal이 `401`을 반환합니다(`AI_HTTP_401`). AI 서버는 문서를 한 번에 하나씩 처리하므로 백엔드도 서버 안의 대기열에서 하나씩 보냅니다. 로컬 경로는 보내지 않습니다. 형식은 AI 브랜치의 `Upload_API.md`를 따릅니다.

**문서 처리** `POST {AI_PROCESS_URL}` (현재 Modal의 `/upload`)

```json
{
  "user_id": 12,
  "document_version_id": "0e5c7a1b-...",
  "file_url": "https://... (R2 Presigned GET, AI_DOWNLOAD_URL_EXPIRES초 유효)"
}
```

`user_id`는 폴더 소유자(`users.id`, BIGINT)입니다. AI는 이 값으로 소유자를 검증하고 `chunks.user_id`에 저장합니다.

AI는 원본을 받아 청킹·임베딩한 뒤 **청크를 DB에 직접 저장**하고, 같은 사용자의 관련 문서를 찾아 알림 내용을 만들어 같은 응답으로 돌려줍니다.

응답 `200`

```json
{
  "status": "success",
  "document_version_id": "0e5c7a1b-...",
  "chunk_count": 12,
  "notification": {
    "title": "알림 제목",
    "bubble_message": "말풍선 문구",
    "related_documents": [
      {
        "related_document_version_id": "8e7d6c5b-...",
        "relationship_type": "conflict",
        "connection_reason": "연결 이유",
        "source_excerpt": "기준 문서 근거 구절",
        "related_excerpt": "관련 문서 근거 구절"
      }
    ]
  }
}
```

관련 문서가 없거나 알림 생성이 최종 실패하면 `notification`은 `null`입니다. 처리 실패는 `500`과 `{"status": "failed", "error_code": "...", "message": "..."}`로 옵니다.

백엔드 처리:

1. `document_version_id`가 요청과 같고 `status`가 `success`인지 확인합니다.
2. DB의 실제 청크 수가 `chunk_count`와 같을 때만 `ready`로 바꿉니다. 다르면 `processing_failed`(`CHUNK_COUNT_MISMATCH`)입니다.
3. `notification`이 있으면 알림을 저장합니다. `source_device_id`는 이 버전을 등록한 기기로 백엔드가 채웁니다. 알림 형식이 틀리거나 저장에 실패해도 문서는 `ready`로 두고 로그만 남깁니다(로그에 알림 본문은 남기지 않음).

`error_code`는 AI가 보낸 코드(영문·숫자·`_`, 50자 이하)를 대문자로 저장합니다. 코드가 없으면 백엔드가 정합니다.

| `error_code` | 원인 |
| --- | --- |
| AI가 보낸 코드 (예: `DB_SAVE_FAILED`) | AI의 문서 처리·청크 저장 실패 |
| `AI_PROCESSING_FAILED` | `status`가 `success`가 아니고 코드가 없음 |
| `AI_HTTP_{상태 코드}` | 200이 아니고 응답에서 코드를 읽을 수 없음 |
| `AI_UNREACHABLE` | AI 서버 연결 실패 |
| `AI_TIMEOUT` | 전체 제한 시간 초과(업로드 `AI_TIMEOUT_SECONDS` 기본 300초, 검색 `AI_SEARCH_TIMEOUT_SECONDS`). 150초가 넘는 처리는 Modal이 303으로 결과 주소를 주며, 백엔드가 같은 호스트일 때만 따라감 |
| `AI_INVALID_REDIRECT` | 다른 호스트로의 리다이렉트 (따라가지 않음) |
| `AI_VERSION_MISMATCH`, `AI_INVALID_RESPONSE` | 응답의 버전 ID·`chunk_count` 형식 오류 |
| `CHUNK_COUNT_MISMATCH` | AI가 알려 준 청크 수와 DB에 저장된 수가 다름 |

현재 AI 서버 확인 결과 (2026-11-24, `D:\Test_Docs` 160개, 이전 형식 기준):

| 항목 | 값 |
| --- | --- |
| 모델 | `sentence-transformers/paraphrase-MiniLM-L3-v2`, 384차원 |
| 처리 성공 형식 | `.md`, `.pdf`, `.docx`, `.pptx`, `.txt` |
| 처리 실패 형식 | `.hwp` (지원하지 않음, `AI_PROCESSING_FAILED`) |
| 처리 시간 | 문서 1개 약 2~3초(대형 PDF 6~16초). 알림 생성(LLM) 시간은 아직 측정 전 |

**기록 검색** `POST {AI_SEARCH_URL}` (Modal의 `/search`. AI 담당이 구현)

```json
{ "query": "예산 변화", "user_id": 7, "scope": { "folder_id": "22222222-...", "directory": "재무" } }
```

`user_id`는 백엔드가 로그인 정보로 확인한 계정입니다. 범위는 백엔드가 검증한 뒤 보내며, 범위가 없으면 `scope`를 빼고 보냅니다. 시간 제한은 `AI_SEARCH_TIMEOUT_SECONDS`(기본 30초)입니다.

응답 `200` (관련도순, 최대 10개)

```json
{
  "results": [
    {
      "document_id": "11111111-...",
      "version": 1,
      "evidence_text": "2026년 예산은 전년 대비 10% 증가했다.",
      "recommendation_reason": "전년 대비 예산이 얼마나 늘었는지 확인할 수 있어요."
    }
  ]
}
```

- 백엔드는 `results`가 배열이고 10개 이하인지, 항목마다 `document_id`가 UUID, `version`이 1 이상 정수, `evidence_text`·`recommendation_reason`이 비어 있지 않은 문자열인지 확인합니다. 하나라도 어긋나면 결과 전체를 버리고 `502`를 반환합니다.
- AI 상태 코드별 처리: `429` → `429`(`Retry-After` 전달), `5xx`·연결 실패·시간 초과 → `503`, 그 밖의 오류(`401`·`404`·`422`) → `502`.
- AI는 청크를 검색할 때 연결 해제한 폴더, 제외 경로, 최신 `ready`가 아닌 버전을 빼야 합니다. 백엔드도 결과를 다시 확인해 빠뜨린 것을 걸러냅니다.

## DB 테이블

[001_initial.sql](../sql/001_initial.sql) 기준입니다. 전체 컬럼과 제약 조건은 SQL 파일을 따릅니다.

| 테이블 | 용도 | 주요 키·제약 |
| --- | --- | --- |
| `users` | 회원 | PK `id`(BIGINT), `(provider, provider_user_id)` 중복 불가 |
| `refresh_token` | 로그인 세션 | PK `id`, `user_id` → `users`, `token_hash` 중복 불가 |
| `used_refresh_tokens` | 이미 사용한 갱신 토큰 | PK `token_hash`, `session_id` → `refresh_token` |
| `desktop_login_codes` | Electron 로그인 일회용 코드 | PK `code_hash` |
| `devices` | 사용자 기기 | PK `device_id`, `user_id` → `users` |
| `folders` | 등록 폴더 | PK `folder_id`, `user_id` → `users`, `status`는 `registered`/`disconnected` |
| `folder_locations` | 기기별 폴더 경로 | PK `(folder_id, device_id)`, `(device_id, normalized_path)` 중복 불가 |
| `folder_exclusions` | 제외 경로 | PK `exclusion_id`, `(folder_id, relative_path)` 중복 불가 |
| `documents` | 문서 | PK `document_id`, `folder_id` → `folders`, `(folder_id, relative_path)` 중복 불가 |
| `document_versions` | 문서 버전·처리 상태 | PK `document_version_id`, `(document_id, version_no)`·`object_key` 중복 불가 |
| `document_locations` | 기기별 문서 경로 | PK `(document_id, device_id)` |
| `chunks` | 청크 텍스트·벡터 | PK `chunk_id`, `(document_version_id, chunk_index)` 중복 불가, `embedding`은 차원 미고정 `vector` |
| `notifications` | 알림 | PK `notification_id`, `user_id` → `users`, `source_document_version_id` → `document_versions`(중복 불가), `source_device_id` → `devices` |
| `search_history` | 최근 검색어(사용자별 최근 10개) | PK `search_history_id`, `user_id` → `users`, `(user_id, query)` 중복 불가. 생성 SQL은 [DB_SCHEMA.md](DB_SCHEMA.md#search_history-생성-sql) |
| `notification_items` | 알림별 관련 문서·관계 유형·연결 이유 | PK `notification_item_id`, `notification_id` → `notifications`, `related_document_version_id` → `document_versions`, 두 컬럼의 조합 중복 불가 |

- `notification_items.relationship_type`은 기본값 없이 `NULL`을 허용하는 PostgreSQL ENUM입니다. 기존 DB에는 백엔드 업데이트 전에 [관계 유형 마이그레이션](../migrations/001_add_notification_relationship_type.sql)을 한 번 적용합니다.
- 상위 행을 삭제하면 하위 행도 함께 삭제됩니다(`ON DELETE CASCADE`). 단, 기기를 삭제하면 `documents.registered_device_id`와 `notifications.source_device_id`는 `NULL`로 바뀝니다.
- API의 `version`은 `document_versions.version_no`, 문서 등록 요청의 `modified_at`은 `file_modified_at`에 저장됩니다.

## 미정 사항

- 알림의 `relationship_type`(`conflict`/`similar`/`duplicate`)은 저장할 컬럼이 아직 없어 저장하지 않습니다. 컬럼이 추가되면 알림 저장·조회에 반영합니다.
- 폴더 연결 해제나 제외 경로 추가 후에도 기존 알림은 그대로 조회됩니다. 숨길지는 팀 결정이 필요합니다.

- `local_path`는 설계 초안대로 평문 저장합니다. 개인정보 고지와 보관 기간은 팀 결정이 필요합니다.
- PK 이름 규칙(`id` vs `테이블_id`)이 정해지면 컬럼 이름이 바뀔 수 있습니다.
- 임베딩 후 새로 제외한 폴더는 검색에서 바로 빠지지만, 이미 올라간 R2 원본·청크는 지우지 않습니다. 삭제 정책은 팀 결정이 필요합니다.
- 경로는 Unicode NFC로 맞춰 비교합니다. Windows 대소문자 구분 정책은 미정이며 현재는 대소문자를 구분합니다.
- 백엔드 ↔ AI 동기/비동기 방식, 검색 API 형식(`/search`), AI 서버 인증은 Modal 프록시 토큰으로 정했습니다. 문서 처리 엔드포인트는 `/upload`로 확인했습니다. 현재는 업로드 완료 응답 후 같은 서버의 메모리 대기열에서 AI를 호출하므로, 처리 중이거나 대기 중에 서버가 꺼지면 그 버전들이 `processing`에 남습니다(작업 큐 도입 시 해결).
- URL 유효 시간(업로드·다운로드 1800초, AI용 600초)과 업로드 크기 제한(100MB)은 임시 기본값이며 환경 변수로 바꿀 수 있습니다.
- 멱등성 기준(최신 버전과 해시·크기 비교)은 팀 확정 전입니다. 파일 삭제·이동·이름 변경은 다른 문서로 보고 기존 문서를 삭제합니다(`DELETE /documents/{document_id}`).
- 지원 파일 형식은 미정입니다. 현재 백엔드는 형식을 제한하지 않아 `.hwp`도 등록·업로드되고 분석 단계에서 실패합니다. 지원 목록이 정해지면 등록 단계에서 거부합니다.
- 임베딩 차원이 정해지면 `chunks.embedding`을 `vector(N)`으로 고정하고 검색 인덱스(HNSW 등)를 추가합니다. 지금은 인덱스 없이 전체 비교합니다. `document_versions.embedding_model`, `embedding_dim`은 새 AI 응답에 없어 채우지 않습니다. AI 모델을 바꾸면 기존 청크는 새 모델로 다시 분석해야 검색됩니다.
- AI 처리 시간 초과(`AI_TIMEOUT_SECONDS`)는 알림 생성(LLM) 시간을 측정한 뒤 다시 정합니다.
- 검색 시간 제한(`AI_SEARCH_TIMEOUT_SECONDS`, 30초)은 AI `/search`의 실제 응답 시간(LLM 이유 작성 포함)을 측정한 뒤 다시 정합니다.
- AI 검색 계약에는 의미(임베딩) 검색만 적혀 있습니다. 고유명사·숫자처럼 글자 그대로 찾아야 하는 검색어를 위해 단어 검색을 섞을지는 AI 담당과 정합니다. 섞더라도 백엔드 ↔ AI 형식은 바뀌지 않습니다.
