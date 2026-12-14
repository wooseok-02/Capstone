# KOKO v0.9.1 — 연결된 폴더 탐색 UI 업데이트

## 목표

기존 v0.9.0의 Electron + React + TypeScript 구조와 모든 업로드·검색·알림·자동 동기화 로직을 유지하면서, 작업실 왼쪽 **연결한 폴더** 사이드바를 보완합니다.

## 적용한 기능

| 기능 | 동작 |
|---|---|
| 이름순 | 한글·영문 폴더명을 이름순 정렬, 숫자 `1`·`2`·`10`은 자연스럽게 정렬 |
| 최신순 | **서버 폴더 등록 시각 `created_at` 내림차순** (기본값) |
| 과거순 | **서버 폴더 등록 시각 오름차순** |
| 검색 | 폴더명으로 즉시 필터링, 앞뒤 공백 무시, 영문 대소문자 구분하지 않음 |
| 추가일 | 폴더 이름 옆에 `추가일 YYYY.MM.DD` 형식. 날짜가 없으면 `날짜 정보 없음` |
| 페이지 이동 | **페이지당 5개**, `1`·`2`·`3` … 숫자 버튼과 이전/다음 버튼. 전체 페이지 이동 가능 |
| 조건 변경 | 검색어와 정렬을 바꾸면 1페이지로 이동, 결과 개수가 줄면 마지막 유효 페이지로 이동 |
| 빈 목록 | 연결된 폴더 없음 / 검색 결과 없음 / 조회 실패를 구분해 안내 |
| 선택만 한 폴더 | 등록 목록으로 오인하지 않도록 `선택 중 (업로드 전)`으로 표시 |

**날짜 의미:** 실제 파일의 추가일이나 파일 수정일이 아니라 **해당 폴더가 KOKO 백엔드에 등록된 날짜**입니다. 2026-11-29 OpenAPI의 `FolderResponse.created_at`을 사용합니다. 화면에서는 한국 시간 기준으로 표시합니다. 서버에 날짜가 없으면 클라이언트에서 임의로 만들지 않습니다.

## 수정한 파일

- `main.js` — `GET /api/v1/folders`의 `created_at`을 Overview 응답에 보존
- `src/workspace/model.ts` — `FolderSummary.created_at` 타입 추가
- `src/workspace/connected-folders.ts` **신규** — 검색·정렬·페이지네이션·날짜 포맷 순수 함수
- `src/workspace/ConnectedFolders.tsx` **신규** — React 상태 기반 사이드바 컴포넌트
- `src/Workspace.tsx` — 기존 4개 제한 및 정적 표시를 새 컴포넌트로 교체
- `renderer/react-workspace.css` — 좁은 사이드바, 날짜, 정렬·검색, 페이지 버튼 스타일 및 다크모드 변수 지원
- `test/connected-folders.test.js` **신규** — 정렬·검색·페이지·날짜·Main API·컴포넌트 회귀 테스트 12개
- `package.json` — 버전 `0.9.1`
- `README.md` — v0.9.1 안내 추가

## 설치·검증

프로젝트 루트(`package.json`이 있는 `KOKO_WORK/`)에서 실행합니다.

```cmd
npm install
npm run check
npm run demo
```

실제 등록 폴더 및 날짜는 로그인한 서버 모드에서 확인할 수 있습니다.

```cmd
npm start
```

- `npm test`: **95개 통과** (기존 83개 + 신규 12개)
- TypeScript/TSX **구문 검사** 및 Electron Main/Preload JavaScript 문법 검사 통과
- 네트워크 문제로 React/Vite 패키지를 설치할 수 없어 `npm run typecheck`(정식 타입 검사)와 `npm run build:ui`, Windows Electron 실사용 검증은 **미진행**
- npm 패키지 다운로드가 가능한 Windows 개발 환경에서 `npm run check` 성공을 확인한 뒤 GitHub에 반영하세요.

## 주의사항

- 이번 페이지 이동은 백엔드가 반환한 **전체 연결 폴더 배열을 프론트에서 5개씩 표시**하는 클라이언트 페이지네이션입니다. 서버 페이지네이션 API를 추가하지 않았습니다.
- 이름 정렬, 날짜 변환, 검색은 연결된 폴더 화면에서만 수행하고 서버/로컬 문서나 파일의 내용을 변경하지 않습니다.
- 팀의 최신 GitHub 브랜치와 실서버는 이 작업 환경에서 직접 검증하지 않았습니다. 병합 전 다른 팀원의 수정 사항과 비교(diff)해 주세요.
- `node_modules`, `.env`, OAuth 토큰, 계정 데이터는 GitHub에 올리지 마세요.
