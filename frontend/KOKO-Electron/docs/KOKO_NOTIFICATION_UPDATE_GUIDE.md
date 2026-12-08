# KOKO v0.7.3 — 알림 내역·상세·말풍선 개발 반영

작성 기준: 2026-12-04 / 사용자 제공 `KOKO 알림 기능 Frontend 개발 요구사항 및 API 연동 명세서`와 알림 화면 참고 이미지 2개.

## 구현 범위

| 화면 및 로직 | 적용 |
|---|---|
| 알림 내역 | LLM `title` 표시, 부제목 제거, 읽음 여부, 최신순 서버 목록, 전체/읽지 않음 필터 |
| 목록/상세 왼쪽 목록 | **8개/페이지**, 숫자 버튼 최대 5개, 이전/다음 페이지 및 페이지 그룹 |
| 알림 상세 | 제목·생성 시각·기준 문서명·현재 기기 원본 위치 정보 |
| 기준 문서 | 읽기 전용 정보 영역. 경로 바로가기/원본 다운로드 없음 |
| 관련 문서 | 각각 독립적인 아코디언, 초기 모두 닫힘, 다중 펼침 허용 |
| 아코디언 상세 | 연결 이유, 기준/관련 문서 각각의 근거 구절, 파일 위치 열기, 해당 버전 원본 다운로드 |
| 읽음 처리 | 상세 열기 성공 후 PATCH; 읽음 갱신 실패 시 성공으로 위장하지 않음 |
| 펫 말풍선 | 서버 `bubble_message`, `source_device_id` 일치 시에만 표시, 개별 X 닫기, 큐 및 중복 방지 |
| Electron Polling | 로그인 이후 5초 간격, 업로드/작업실 창과 독립, 로그아웃/종료 시 중단, 요청 중첩 방지, 실패 백오프 |
| 실제 서버 API | Electron Main의 기존 Bearer 인증 경로로 GET 목록·상세, PATCH 읽음, 위치 조회·다운로드 API 연결 |
| 시연 | `npm run demo`에서만 명시적인 83건 예시 데이터(11페이지) 사용; 실제 서버 응답을 위조하지 않음 |

## 주요 변경 소스

- `main.ts` — 계정별 신규 알림 지속 감시, 안전한 문서 위치/관련 문서 확인 IPC, 펫 말풍선 큐 및 ACK
- `preload.ts`, `src/types.ts` — 신규 IPC의 제한된 브리지와 반환 타입
- `src/workspace/Pages.tsx` — 2개 화면의 React UI 및 관련 문서 아코디언
- `src/workspace/useWorkspaceModel.ts` — 목록/상세 상태, 서버 페이지네이션, 비동기 경쟁 방지
- `src/workspace/model.ts`, `lib/notification-pagination.ts` — 신규 API 필드와 8/5 페이지 규칙
- `src/Pet.tsx` — 말풍선 닫기/다음 알림 표시
- `renderer/notification-ui.css`, `renderer/workspace-react.html` — 화면 전용 스타일과 진입점 연결
- `test/notifications-upgrade.test.js` — 페이지 규칙, IPC, 알림 API 필드 및 화면 계약 회귀 테스트

## 실행·검증

`KOKO_WORK`(package.json 있는 곳)에서:

```cmd
npm install
npm run check
npm run demo
```

실제 Backend 연동은 `npm start`에서 로그인 후 확인합니다. 화면 참고 이미지의 **차콜색 다크 테마**를 보려면 KOKO 설정에서 다크모드를 켭니다.

### 이 환경에서 확인한 사실

- Electron TS 변환 산출물을 만든 뒤 `node --test`: **113/113 통과**.
- React/TypeScript 변경 파일과 Electron 소스: TypeScript 문법 변환 진단 통과.
- 핵심 서비스 7개 모듈의 독립 `strict` 타입 검사: 통과(설치된 Node 타입 정의 사용).
- **정식 React/Vite 빌드, 공식 Electron 타입 정의로 전체 컴파일, Windows GUI를 수정본으로 실행한 결과는 이 제작 환경에서 확보하지 못함.** 실제 서버/R2/AI/다기기 종단 간 검증도 미완료.

### 실제 Backend와의 전제

사용자 제공 명세에 따르면 알림 데이터 저장·조회는 로컬 PostgreSQL 테스트가 통과했으나 신규 `bubble_message`, `source_excerpt`, `related_excerpt`, `source_device_id` 전파까지 실제 배포 서버에 적용된 것은 확인되지 않았습니다. 해당 필드가 없거나 NULL이면 UI에서는 안내문 또는 비활성 상태로 처리하며, 프론트엔드에서 임의의 AI 근거를 만들어 표시하지 않습니다.

파일 위치/자동 삭제와 관련된 기존 보안·동기화 정책은 그대로 두었습니다. 실제 데이터가 삭제될 수 있는 동기화 테스트는 백업이 있는 **테스트 전용 폴더**에서만 실시하세요.

## 참고 자료

- [`KOKO_NOTIFICATION_FRONTEND_API_SPEC_2026_12_04.md`](KOKO_NOTIFICATION_FRONTEND_API_SPEC_2026_12_04.md)
- [`screenshots/notification-history-reference.webp`](screenshots/notification-history-reference.webp)
- [`screenshots/notification-detail-reference.webp`](screenshots/notification-detail-reference.webp)
