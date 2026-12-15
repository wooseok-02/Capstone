# feat(frontend): KOKO v0.6.0 — 2026-11-29 OpenAPI 및 알림·AI 검색 연동

## 요약

백엔드에서 제공한 `2026_11_29_openapi.json`과 `KOKO 알림 API 명세서(2026-11-29)`를 기준으로 KOKO v0.5.0 UI를 실제 인증된 API와 연결했습니다. 기존 펫/로그인/자동 동기화/DEMO 분기를 유지합니다.

## 변경 사항

- **알림 목록**: `GET /api/v1/notifications`에 `limit/offset/unread_only` 쿼리 전달, 백엔드의 `total_count`/`unread_count`로 건수 표시. 20건 단위 더 보기와 새로고침 구현.
- **알림 상세**: `GET /api/v1/notifications/{id}`로 기준 문서, 연결된 문서별 `connection_reason` 조회.
- **읽음 처리**: 상세 GET 자체는 읽음 변경하지 않음. 미확인 항목을 연 경우 `PATCH /api/v1/notifications/{id}/read` 별도 호출 후 건수 갱신.
- **관련 기록**: 기존 샘플 연결 내용을 실제 서버 알림으로 대체. 목록 응답에 없는 원문 근거·폴더 경로를 임의로 생성하지 않음.
- **AI 검색**: `POST /api/v1/search` (`query`, `top_k=10`), 청크 `snippet` 및 원래의 코사인 유사도 `score`, 문서 ID/버전 표시.
- **문서 직접 열기**: 현재 PC의 기기별 문서 위치 GET 후 실제 파일과 문서 버전 SHA-256 검증.
- **다운로드**: `POST /api/v1/documents/{id}/download-url`의 필수 JSON 본문 `{}` 또는 `{ "version": N }` 처리. 알림이 참조하는 정확한 버전으로 R2 Presigned GET 수행.
- **위치 갱신**: 다운로드 이후 `PUT /api/v1/documents/{id}/locations/{device_id}` 요청(로컬 경로, 버전, SHA-256).
- **재탐색**: 수동 재탐색 시 `POST /api/v1/folders/{folder_id}/rescan` 후 Electron 로컬 재탐색.
- **기존 코드 수정**: `DocumentDetailResponse.latest_version`이 정수라는 명세에 맞춰 재분석 재시도 및 상세 화면 버전 처리 수정.
- **데모 유지**: `npm run demo`에서는 서버 통신 없이 예시 데이터만 사용. 실제 모드에서는 가짜 알림/근거를 노출하지 않음.

## 안전 및 API 한계

- 프론트 소스에 서버·DB 비밀번호 또는 OAuth 시크릿을 넣지 않음.
- API 요청은 Electron Main에서 수행하고 Renderer에는 토큰·서명 URL이 전달되지 않음.
- 서버가 반환하는 임의 로컬 경로를 즉시 열지 않고 등록된 폴더/버전/해시로 검증.
- 현재 서버에서 지원하는 알림은 관련 기록 추천 유형만. **모두 읽음**, **원문 인용**, **보관함**, **실시간 푸시**, **알림 생성 공개 API**는 없음.
- AI 추천 알림의 자동 생성 파이프라인은 백엔드 미연결 상태일 수 있음. 그때 실제 알림 0건은 예상 가능한 상태.

## 테스트

- `npm test`: **46/46 통과** (기존 32 + 새 API 계약 테스트 14).
- 모의 Electron/백엔드 응답을 이용한 브라우저 점검: 알림 목록→상세→PATCH→AI 검색→버전 지정 다운로드 요청; DEMO 유지 검증.
- **실제 Windows GUI, 팀 서버 OAuth·R2·AI 통합 테스트는 아직 미실시**.

## 리뷰 요청

- 백엔드: 실제 알림·검색·위치·다운로드 JSON 응답과 2026-11-29 OpenAPI 명세 일치 여부 검증.
- 프론트엔드: 화면 배율/동기화/알림 페이지네이션/미확인 건수/실패 메시지 확인.
- 팀: 알림 생성 시 AI 결과 전달, `source_device_id` 기반 말풍선 정책, 모두 읽음 및 보관함 요구사항 추후 합의.

실행 및 자세한 검증 순서: `README_V06_KO.md`, `docs/TEAM_INTEGRATION_TEST_V06.md`.
