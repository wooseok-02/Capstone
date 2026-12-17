# DB 스키마

서버 DB(PostgreSQL 17 + pgvector)의 현재 테이블 구조입니다. 2026-12-03에 서버 DB에서 `pg_dump --schema-only`로 뽑은 결과를 정리했습니다.

- **ID 규칙:** `users`, `refresh_token`만 `bigint`(1, 2, 3… 자동 증가)이고, 나머지 테이블의 ID는 모두 `uuid`입니다. 다른 테이블의 `user_id`도 `users.id`를 따라 `bigint`입니다.
- **시각:** 모든 시각 컬럼은 `timestamptz`(시간대 포함)입니다.
- **삭제:** 대부분의 FK가 `ON DELETE CASCADE`라서 상위 행을 지우면 하위 행도 함께 지워집니다. 예외는 아래 [삭제 시 함께 지워지는 것](#삭제-시-함께-지워지는-것)에 정리했습니다.

## 목차

- [테이블 관계](#테이블-관계)
- [회원·로그인](#회원로그인): `users`, `refresh_token`, `used_refresh_tokens`, `desktop_login_codes`
- [기기·폴더](#기기폴더): `devices`, `folders`, `folder_locations`, `folder_exclusions`
- [문서](#문서): `documents`, `document_versions`, `document_locations`
- [청크·임베딩](#청크임베딩): `chunks`
- [알림](#알림): `notifications`, `notification_items`
- [검색](#검색): `search_history`
- [인덱스](#인덱스)
- [삭제 시 함께 지워지는 것](#삭제-시-함께-지워지는-것)
- [남은 작업](#남은-작업)

---

## 테이블 관계

```mermaid
erDiagram
    users ||--o{ refresh_token : "로그인 세션"
    refresh_token ||--o{ used_refresh_tokens : "사용한 토큰"
    users ||--o{ devices : "기기"
    users ||--o{ folders : "폴더"
    folders ||--o{ folder_locations : "기기별 위치"
    devices ||--o{ folder_locations : ""
    folders ||--o{ folder_exclusions : "제외 경로"
    folders ||--o{ documents : "문서"
    documents ||--o{ document_versions : "버전"
    documents ||--o{ document_locations : "기기별 위치"
    devices ||--o{ document_locations : ""
    document_versions ||--o{ chunks : "청크"
    users ||--o{ chunks : "소유자"
    users ||--o{ notifications : "알림"
    document_versions ||--o{ notifications : "알림 원인 문서"
    notifications ||--o{ notification_items : "관련 문서"
    users ||--o{ search_history : "최근 검색어"
    document_versions ||--o{ notification_items : ""
```

`desktop_login_codes`는 다른 테이블과 연결되지 않습니다.

---

## 회원·로그인

### `users`

소셜 로그인으로 가입한 회원입니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | ✗ | 자동 증가 | **PK** |
| `provider` | `varchar(20)` | ✗ | | 소셜 로그인 제공자 (`google`, `kakao`, `naver`) |
| `provider_user_id` | `varchar(255)` | ✗ | | 제공자가 준 회원 식별자 |
| `nickname` | `varchar(50)` | ○ | | 닉네임. 제공자가 주지 않으면 NULL |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 가입 시각 |
| `updated_at` | `timestamptz` | ✗ | 현재 시각 | 수정 시각 |

- **UNIQUE** `(provider, provider_user_id)`: 같은 소셜 계정으로 두 번 가입되지 않습니다.

### `refresh_token`

로그인 세션입니다. 세션마다 한 행이며, Access Token의 `sid`가 이 테이블의 `id`입니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `id` | `bigint` | ✗ | 자동 증가 | **PK** (세션 ID) |
| `user_id` | `bigint` | ✗ | | **FK** → `users.id` (CASCADE) |
| `token_hash` | `varchar(64)` | ✗ | | 현재 Refresh Token의 해시. **UNIQUE**. 원문은 저장하지 않습니다 |
| `expires_at` | `timestamptz` | ✗ | | 세션 만료 시각 |
| `revoked_at` | `timestamptz` | ○ | | 로그아웃 시각. NULL이면 유효한 세션 |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 로그인 시각 |

### `used_refresh_tokens`

토큰 갱신 때 이미 한 번 쓴 Refresh Token입니다. 같은 토큰이 다시 들어오면 탈취로 보고 세션을 끊는 데 씁니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `token_hash` | `varchar(64)` | ✗ | | **PK**. 사용한 토큰의 해시 |
| `session_id` | `bigint` | ✗ | | **FK** → `refresh_token.id` (CASCADE) |
| `used_at` | `timestamptz` | ✗ | 현재 시각 | 사용한 시각 |

### `desktop_login_codes`

Electron 앱 로그인에 쓰는 일회용 코드입니다. 브라우저에서 소셜 로그인을 마치면 이 코드가 앱으로 전달되고, 앱이 `POST /auth/exchange`로 토큰과 바꿉니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `code_hash` | `varchar(64)` | ✗ | | **PK**. 일회용 코드의 해시 |
| `code_challenge` | `varchar(43)` | ✗ | | PKCE 검증값 |
| `provider` | `varchar(20)` | ✗ | | 소셜 로그인 제공자 |
| `provider_user_id` | `varchar(255)` | ✗ | | 제공자의 회원 식별자 |
| `nickname` | `varchar(50)` | ○ | | 닉네임 |
| `expires_at` | `timestamptz` | ✗ | | 코드 만료 시각 |

---

## 기기·폴더

### `devices`

사용자가 앱을 설치한 기기입니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `device_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `user_id` | `bigint` | ✗ | | **FK** → `users.id` (CASCADE) |
| `device_name` | `text` | ✗ | | 기기 이름 |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 등록 시각 |

### `folders`

사용자가 등록한 폴더입니다. 기기와 상관없는 논리적인 폴더이고, 기기별 실제 경로는 `folder_locations`에 있습니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `folder_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `user_id` | `bigint` | ✗ | | **FK** → `users.id` (CASCADE) |
| `folder_name` | `text` | ✗ | | 폴더 이름 |
| `status` | `varchar(20)` | ✗ | `'registered'` | `registered` 또는 `disconnected`(연결 해제) |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 등록 시각 |

### `folder_locations`

폴더가 각 기기의 어느 경로에 있는지 저장합니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `folder_id` | `uuid` | ✗ | | **PK**. **FK** → `folders.folder_id` (CASCADE) |
| `device_id` | `uuid` | ✗ | | **PK**. **FK** → `devices.device_id` (CASCADE) |
| `local_path` | `text` | ✗ | | 앱이 보낸 로컬 경로 원문 |
| `normalized_path` | `text` | ✗ | | 비교용으로 정규화한 경로 |
| `last_seen_at` | `timestamptz` | ○ | | 마지막으로 확인된 시각 |

- **PK** `(folder_id, device_id)`
- **UNIQUE** `(device_id, normalized_path)`: 한 기기에서 같은 경로를 두 번 등록할 수 없습니다(`409`).

### `folder_exclusions`

폴더 안에서 업로드하지 않을 경로입니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `exclusion_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `folder_id` | `uuid` | ✗ | | **FK** → `folders.folder_id` (CASCADE) |
| `relative_path` | `text` | ✗ | | 폴더 루트 기준 경로. 이 경로와 그 하위가 모두 제외됩니다 |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 추가 시각 |

- **UNIQUE** `(folder_id, relative_path)`

---

## 문서

### `documents`

폴더 안의 문서 하나입니다. 파일 내용과 상태는 버전마다 다르므로 `document_versions`에 있습니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `document_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `folder_id` | `uuid` | ✗ | | **FK** → `folders.folder_id` (CASCADE) |
| `relative_path` | `text` | ✗ | | 폴더 루트 기준 경로. 구분자는 `/`, 유니코드는 NFC |
| `file_name` | `text` | ✗ | | 파일 이름 |
| `registered_device_id` | `uuid` | ○ | | 처음 등록한 기기. **FK** → `devices.device_id` (**SET NULL**) |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 등록 시각 |

- **UNIQUE** `(folder_id, relative_path)`: 같은 폴더에 같은 경로의 문서는 하나뿐입니다.

### `document_versions`

문서의 버전입니다. 파일을 수정할 때마다 `version_no`가 1씩 늘어난 새 행이 생깁니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `document_version_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `document_id` | `uuid` | ✗ | | **FK** → `documents.document_id` (CASCADE) |
| `version_no` | `integer` | ✗ | | 버전 번호. 1 이상 |
| `object_key` | `text` | ✗ | | R2 저장 경로 (`{user_id}/{document_id}/v{n}.확장자`). **UNIQUE** |
| `file_size` | `bigint` | ✗ | | 파일 크기(바이트). 0 이상 |
| `sha256` | `char(64)` | ✗ | | 파일 내용 해시 |
| `mime_type` | `text` | ✗ | | 파일 형식 |
| `file_modified_at` | `timestamptz` | ○ | | 로컬 파일의 수정 시각 |
| `status` | `varchar(20)` | ✗ | `'upload_pending'` | 처리 상태 (아래 표) |
| `error_code` | `text` | ○ | | 실패 원인 코드 (예: `AI_PROCESSING_FAILED`, `AI_HTTP_404`) |
| `embedding_model` | `text` | ○ | | 임베딩 모델 이름. 새 AI 응답에 없어 지금은 채우지 않습니다 |
| `embedding_dim` | `integer` | ○ | | 임베딩 차원 수. 지금은 채우지 않습니다 |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 버전 등록 시각 |
| `uploaded_at` | `timestamptz` | ○ | | R2 업로드 확인 시각 |
| `processed_at` | `timestamptz` | ○ | | AI 처리 완료(또는 실패) 시각 |

- **UNIQUE** `(document_id, version_no)`

**`status` 값**

| 값 | 의미 |
| --- | --- |
| `registered` | 등록만 됨 |
| `upload_pending` | R2 업로드 대기 |
| `uploaded` | R2 업로드 확인됨 |
| `processing` | AI 분석 중 |
| `ready` | AI 분석과 청크 저장 완료. 검색 대상 |
| `upload_failed` | R2 업로드 실패 |
| `processing_failed` | AI 분석 또는 청크 저장 실패 (`error_code` 참고) |

임베딩 모델은 하나로 고정해 씁니다. 검색은 검색어 벡터와 차원이 같은 청크만 비교하며, 모델을 바꾸면 모든 문서를 다시 임베딩해야 합니다.

### `document_locations`

문서가 각 기기의 어느 경로에 있는지 저장합니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `document_id` | `uuid` | ✗ | | **PK**. **FK** → `documents.document_id` (CASCADE) |
| `device_id` | `uuid` | ✗ | | **PK**. **FK** → `devices.device_id` (CASCADE) |
| `local_path` | `text` | ✗ | | 그 기기의 로컬 경로 |
| `version_no` | `integer` | ○ | | 그 기기에 있는 버전 |
| `sha256` | `char(64)` | ○ | | 그 기기에 있는 파일의 해시 |
| `last_verified_at` | `timestamptz` | ○ | | 마지막 확인 시각 |

---

## 청크·임베딩

### `chunks`

AI가 문서를 나눈 조각(청크)과 그 임베딩 벡터입니다. **AI 서버가 DB에 직접 저장**하고, 백엔드는 저장된 청크 수가 AI 응답의 `chunk_count`와 같은지 확인한 뒤 버전을 `ready`로 바꿉니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `chunk_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `document_version_id` | `uuid` | ✗ | | **FK** → `document_versions.document_version_id` (CASCADE) |
| `chunk_index` | `integer` | ✗ | | 문서 안에서의 순서. 0 이상 |
| `chunk_text` | `text` | ✗ | | 청크 본문 |
| `embedding` | `vector` | ✗ | | 임베딩 벡터 (pgvector). 차원은 고정하지 않았습니다 |
| `user_id` | `bigint` | ○ | | 문서 소유자(폴더 주인). **FK** → `users.id` (CASCADE). 사용자별 유사 문서 비교용 |
| `page_numbers` | `integer[]` | ○ | | 청크가 나온 원본 페이지 번호들 (예: `{3}`, `{3,4}`). 페이지가 없는 형식이면 NULL |

- **UNIQUE** `(document_version_id, chunk_index)`
- `user_id`는 `chunks → document_versions → documents → folders.user_id`로도 구할 수 있지만, 조인 없이 사용자별로 거르려고 함께 저장합니다.

---

## 알림

### `notifications`

사용자에게 보내는 "관련 문서를 찾았다" 알림입니다. 알림을 만든 원인 문서 버전마다 한 건입니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `notification_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `user_id` | `bigint` | ✗ | | **FK** → `users.id` (CASCADE) |
| `source_document_version_id` | `uuid` | ✗ | | 알림을 만든 원인 문서 버전. **FK** → `document_versions` (CASCADE). **UNIQUE** |
| `source_device_id` | `uuid` | ○ | | 원인 문서를 올린 기기. **FK** → `devices.device_id` (**SET NULL**) |
| `created_at` | `timestamptz` | ✗ | 현재 시각 | 알림 생성 시각 |
| `is_read` | `boolean` | ✗ | `false` | 읽음 여부 |
| `title` | `text` | ○ | | 알림 제목 (AI·LLM 생성). 컬럼 추가 전 알림은 NULL |
| `bubble_message` | `text` | ○ | | 펫 말풍선 문구. 컬럼 추가 전 알림은 NULL |

- **UNIQUE** `(source_document_version_id)`: 같은 문서 버전으로 알림이 두 번 만들어지지 않습니다.

### `notification_items`

알림 하나에 딸린 관련 문서 목록입니다. 관련 문서마다 한 행입니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `notification_item_id` | `uuid` | ✗ | 랜덤 | **PK** |
| `notification_id` | `uuid` | ✗ | | **FK** → `notifications.notification_id` (CASCADE) |
| `related_document_version_id` | `uuid` | ✗ | | 관련 문서 버전. **FK** → `document_versions` (CASCADE) |
| `connection_reason` | `text` | ✗ | | 두 문서가 연결된 이유 |
| `source_excerpt` | `text` | ○ | | 기준 문서의 근거 구절 |
| `related_excerpt` | `text` | ○ | | 관련 문서의 근거 구절 |

- **UNIQUE** `(notification_id, related_document_version_id)`
- 관련 문서가 모두 삭제된 알림은 목록에 나오지 않습니다.

---

## 검색

### `search_history`

최근 검색어입니다. 같은 계정의 모든 기기에서 같은 목록을 보여 줍니다. 2026-12-03 덤프 이후 추가한 테이블이라 기존 DB에는 아래 [생성 SQL](#search_history-생성-sql)을 한 번 실행합니다.

| 컬럼 | 타입 | NULL | 기본값 | 설명 |
| --- | --- | --- | --- | --- |
| `search_history_id` | `uuid` | ✗ | 랜덤 | **PK**. API의 `id` |
| `user_id` | `bigint` | ✗ | | **FK** → `users.id` (CASCADE) |
| `query` | `text` | ✗ | | 검색어(앞뒤 공백 제거, NFC). 1~2000자 |
| `searched_at` | `timestamptz` | ✗ | 현재 시각 | 마지막으로 검색한 시각 |

- **UNIQUE** `(user_id, query)`: 같은 검색어는 한 행만 두고 `searched_at`만 최신으로 올립니다.
- 검색어는 개인정보일 수 있어 백엔드가 저장할 때마다 사용자별 **최근 10개만** 남기고 지웁니다.

#### `search_history` 생성 SQL

다시 실행해도 안전합니다(`IF NOT EXISTS`).

```sql
CREATE TABLE IF NOT EXISTS search_history (
    search_history_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    query text NOT NULL CHECK (char_length(query) BETWEEN 1 AND 2000),
    searched_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT search_history_user_query_key UNIQUE (user_id, query)
);

CREATE INDEX IF NOT EXISTS search_history_user_searched_at_idx
    ON search_history (user_id, searched_at DESC);
```

---

## 인덱스

PK와 UNIQUE 제약이 만드는 인덱스 외에 따로 만든 인덱스입니다.

| 인덱스 | 테이블 | 컬럼 | 용도 |
| --- | --- | --- | --- |
| `refresh_token_user_id_idx` | `refresh_token` | `user_id` | 회원의 세션 조회 |
| `used_refresh_tokens_session_id_idx` | `used_refresh_tokens` | `session_id` | 세션의 사용한 토큰 조회 |
| `desktop_login_codes_expires_at_idx` | `desktop_login_codes` | `expires_at` | 만료된 코드 정리 |
| `devices_user_id_idx` | `devices` | `user_id` | 회원의 기기 조회 |
| `folders_user_id_status_idx` | `folders` | `user_id, status` | 회원의 연결된 폴더 조회 |
| `document_versions_status_idx` | `document_versions` | `document_id, status` | 문서의 상태별 버전 조회 |
| `idx_chunks_user_id` | `chunks` | `user_id` | 사용자별 청크 거르기 |
| `search_history_user_searched_at_idx` | `search_history` | `user_id, searched_at DESC` | 회원의 최근 검색어 조회 |
| `notifications_user_created_at_idx` | `notifications` | `user_id, created_at DESC, notification_id DESC` | 알림 목록 최신순 조회 |
| `notification_items_related_version_idx` | `notification_items` | `related_document_version_id` | 문서 버전 삭제 시 관련 알림 항목 찾기 |

`chunks.embedding`에는 아직 벡터 검색 인덱스(HNSW 등)가 없어서 전체 비교로 검색합니다.

---

## 삭제 시 함께 지워지는 것

| 지우는 것 | 함께 지워지는 것 |
| --- | --- |
| 회원(`users`) | 세션, 기기, 폴더(와 그 아래 전부), 청크, 알림, 검색 기록 |
| 폴더(`folders`) | 기기별 위치, 제외 경로, 문서(와 그 아래 전부) |
| 문서(`documents`) | 버전, 기기별 위치, 그 버전의 청크와 알림 |
| 문서 버전(`document_versions`) | 그 버전의 청크, 그 버전이 원인인 알림, 그 버전을 가리키는 알림 항목 |
| 기기(`devices`) | 그 기기의 폴더·문서 위치 |

**지워지지 않고 NULL이 되는 것**: 기기를 지워도 `documents.registered_device_id`, `notifications.source_device_id`는 NULL로 바뀌고 문서와 알림은 남습니다.

R2의 원본 파일은 DB 밖에 있으므로, 문서 삭제 API가 R2에서 `{user_id}/{document_id}/` 아래 파일을 따로 지웁니다.

---

## 남은 작업

- **`chunks.user_id` NOT NULL**: 지금은 NULL을 허용합니다. AI 서버의 청크 저장 코드는 `user_id`를 넣으므로, 기존 NULL을 채운 뒤 `NOT NULL`을 겁니다.
- **`chunks.page_numbers`**: AI 서버가 청크를 저장할 때 함께 넣습니다. 페이지가 없는 형식이면 NULL입니다.
- **`notification_items.relationship_type`**: AI 응답의 관계 유형(`conflict`/`similar`/`duplicate`)을 저장할 컬럼이 아직 없습니다.
- **`chunks.embedding` 차원 고정**: 임베딩 모델이 확정되면 `vector(N)`으로 고정하고 HNSW 등 검색 인덱스를 추가합니다.
