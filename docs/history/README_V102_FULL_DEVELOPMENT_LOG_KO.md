# KOKO v1.0.2 — Electron + React + TypeScript 검증 보강판

> **이 환경에서 확인:** 자동 테스트 107/107 통과, Electron TypeScript 컴파일(임시 Electron 타입 선언), 핵심 서비스 7개 모듈 엄격 타입 검사 통과. **미확인:** 공식 React/Vite 빌드(패키지 설치 불가), Windows GUI, Electron Main/Preload 전체 strict 검사, 실제 서버 업로드·삭제. 상세: [`KOKO_v1.0.2_VERIFICATION_REPORT_KO.md`](KOKO_v1.0.2_VERIFICATION_REPORT_KO.md).

기존 v1.0.1 기능·디자인은 유지하며 빌드 검사와 CI·Windows 검증 도구를 추가한 버전입니다. 과거 v1.0.1 변경 내역은 아래에 보존합니다.

---

# KOKO v1.0.1 — Electron + React + TypeScript 전체 소스 전환 및 실행 타입 오류 수정

**v0.9.1의 업로드·AI 검색·추천 알림·클라우드 자동 동기화·다크모드·연결 폴더 UI를 유지하면서**, Electron 메인·프리로드·서비스의 원본까지 TypeScript로 전환한 소스 버전입니다.

> **중요:** 소스 수준에서 JavaScript 애플리케이션 모듈을 없애고 `main.ts`·`preload.ts`·`lib/*.ts`·React `.tsx`를 사용합니다. Electron은 TypeScript를 직접 실행하지 않으므로 실행 시 `tsc`로 JavaScript를 자동 생성합니다. 자동 테스트 **104개 통과**(기존 103개 + 테마 타입 회귀 테스트 1개). **실제 React/Vite 의존성 설치, React 빌드, Windows/macOS Electron GUI, 팀 서버/R2/AI 연결은 이 환경에서 확인하지 못했습니다.** 따라서 모든 실사용 기능의 동등성까지 검증 완료된 배포판은 아닙니다.

## v1.0.1 긴급 수정 — 다크모드 TypeScript 컴파일 오류

- Windows `npm start`/`npm run demo`에서 `main.ts:333`, `main.ts:814`의 `TS2322`로 빌드가 중단되는 오류를 수정했습니다.
- `lib/theme-preferences.ts`에 `ThemeMode = 'light' | 'dark'` 타입을 정의하고, `normalizeTheme()`/`loadTheme()`의 반환값에 적용했습니다.
- `main.ts`의 `selectedTheme`을 `ThemeMode`로 명시하고 기존 `nativeTheme.themeSource` 두 할당문과 다크모드 저장·복원 동작을 유지했습니다.
- 타입 계약 회귀 테스트 1개를 추가하여 **104개 자동 테스트 통과**를 확인했습니다.
- 이번 수정은 Electron 컴파일 단계의 오류를 대상으로 합니다. **React/Vite 실제 빌드와 Windows Electron GUI 실행은 이 환경에서 확인하지 못했습니다.**

## 기술 스택 및 실행 책임

| 계층 | 원본 소스 | 담당 역할 |
|---|---|---|
| **Electron Main + TypeScript** | `main.ts` | 투명 펫 창·작업실·로그인 창·시스템 트레이·OAuth·파일 접근·IPC 보안 |
| **Electron Preload + TypeScript** | `preload.ts`, `src/types.ts` | 타입이 정의된 안전한 `window.koko` IPC 브리지 |
| **Node.js 서비스 + TypeScript** | `lib/*.ts` (10개) | API·인증·토큰 저장·SHA-256·R2 업로드·파일 감지·동기화·삭제 안전장치 |
| **React 18 + TypeScript** | `src/**/*.tsx`, `src/**/*.ts` | 코코 펫·로그인·작업실·폴더 트리·AI 검색·알림·다크모드·연결 폴더 정렬/검색/페이지 |
| **빌드** | `tsconfig.electron.json`, `vite.config.ts` | `tsc`로 메인/서비스 JavaScript 생성, Vite로 React UI 빌드 |
| **팀 서버** | FastAPI · R2 · AI | 실제 문서·계정·검색·추천 알림 처리 (별도 서비스) |

React는 **화면 표시 상태**, Electron Main은 **실제 파일 및 업로드 작업**을 담당합니다. 업로드는 작업실 화면을 이동하거나 닫더라도 Main에서 관리됩니다. Electron Main까지 React로 옮기는 것은 보안 및 운영체제 접근상 올바르지 않습니다.

## v1.0.0에서 달라진 점

- `main.js` 원본 → **`main.ts`**, `preload.js` 원본 → **`preload.ts`**, `lib/*.js` 원본 → **`lib/*.ts`**.
- `preload.ts`의 `window.koko` 노출 객체가 React와 공유하는 **`KokoBridge` 인터페이스**를 구현하도록 연결.
- 기존 펫 복구 화면 `renderer/pet.html`·`renderer/pet.js`·`renderer/theme.js` 제거; **React 펫만 로드**하고 빌드/렌더 실패 시 오류를 표시하도록 변경.
- 빌드: `npm run build:electron` → 생성 JS (`main.js`, `preload.js`, `lib/*.js`, Git 추적 제외), `npm run build:ui` → `renderer/react-dist/`.
- `npm run demo`·`npm start`·`npm run dist:win`·`npm run dist:mac`에서 **Electron TS 컴파일 + React UI 빌드를 선행**.
- 기존 95개 테스트 + 신규 8개 타입 전환·빌드·보안·동작 보존 테스트 → **총 103개 통과**.
- API·R2·자동 삭제의 의미나 서버 계약은 임의로 변경하지 않았음. 클라우드 삭제는 기존과 동일하게 **새로 명시적 동의를 받은 폴더만** 처리.

## 설치 · 실행 · 검사

Node.js 22.16 이상과 npm이 필요합니다. `package.json`이 있는 `KOKO_WORK` 폴더에서 실행하세요.

```cmd
npm install
npm run check
npm run demo
```

로그인과 실제 서버 연결은 `npm start`를 사용합니다. 빌드 단계가 분리되어 있으므로 문제 발생 시 다음을 각각 확인할 수 있습니다.

```cmd
npm run typecheck
npm run build:electron
npm run build:ui
npm test
npm run dist:win
```

`npm run check`는 **React TypeScript 검사, Electron TypeScript 검사, 자동 테스트, Vite 빌드**를 순서대로 실행합니다. npm 패키지를 설치해야 이 전체 검사가 가능합니다. 이 제작 환경에서는 npm 레지스트리에 접속할 수 없어 실제 Vite 빌드는 미검증입니다. 새 `package-lock.json`은 `npm install` 성공 후 생성되며 GitHub에 포함하세요.

### GitHub에 올릴 파일

`main.ts`, `preload.ts`, `lib/*.ts`, `src/`, `renderer/`(HTML/CSS 소스), `assets/`, `test/`, `types/`, `scripts/`, `package.json`, `tsconfig*.json`, `vite.config.ts`, README 및 배치 파일을 올리세요.

**올리지 않을 파일:** `node_modules/`, `.electron-build/`, 생성된 `main.js`, 생성된 `preload.js`, 생성된 `lib/*.js`, `renderer/react-dist/`, `dist/`, `.env` 및 토큰. `.gitignore`에 등록되어 있습니다. **기존 저장소에 JavaScript 파일이 이미 추적 중이라면 `.gitignore`만으로는 삭제되지 않으므로 Git 추적을 별도로 해제해야 합니다.** [`GITHUB_UPLOAD_README_KO.md`](GITHUB_UPLOAD_README_KO.md)를 참고하세요.

## v0.9.1 — 연결된 폴더 탐색 개선

- 작업실 왼쪽 **연결한 폴더** 목록에 **이름순 / 최신순 / 과거순** 정렬과 **폴더명 검색** 추가
- 기존 4개까지만 표시하던 제한 제거, **5개씩 페이지 이동** (`1`, `2`, `3` … 및 `이전` / `다음`)
- `생성형 ai` 등 개별 폴더 이름과 함께 **추가일(서버 폴더 등록일 `created_at`)** 표시
- 기준 날짜가 서버에 없는 경우 날짜를 만들지 않고 **날짜 정보 없음**으로 표기
- 검색·정렬 변경 시 1페이지로 이동하고, 폴더 개수가 변경되면 유효한 페이지로 자동 보정
- 연결 목록에는 **서버에 등록된 폴더만** 포함. 업로드 전 선택한 폴더는 별도로 `선택 중`으로 표시
- 라이트/다크 공통 스타일, 폴더 목록 자체는 React 상태로 처리, Electron과 API 로직 유지

폴더 날짜는 **각 파일의 생성일·수정일이 아니라 서버에 폴더를 연결한 날짜**입니다. 서버 `GET /api/v1/folders`의 `created_at`을 기존 Electron Main을 통해 전달해 사용하며 별도 API를 만들지 않습니다.

자세한 변경·검증 내용: [`README_V091_CONNECTED_FOLDERS_KO.md`](README_V091_CONNECTED_FOLDERS_KO.md).

## Windows 실행

1. 이 저장소(`package.json` 위치)에서 CMD 또는 터미널 실행
2. Node.js 및 npm 설치 확인

```cmd
npm install
npm run typecheck
npm test
npm run build:ui
npm run demo
```

- `npm run demo`: **로그인/서버 없이 UI 시연**. 표시되는 데모 알림과 문서는 예시이며 실제 업로드·AI 분석이 아닙니다.
- `npm start`: **실제 서버 및 로그인**. OAuth 로그인 후 문서를 연결합니다.
- `npm run check`: TypeScript 검사 + 자동 테스트 + Vite UI 빌드
- `npm run dist:win`: Windows 설치 EXE 패키징 시도(Windows에서 검증 필요)
- `npm run dist:mac`: macOS DMG 패키징 시도(macOS에서 검증 필요)

**주의:** 업로드·클라우드 자동 삭제 테스트는 백업이 있는 별도 테스트 폴더에서 수행하세요. 새로 동의한 폴더의 로컬 파일 삭제가 클라우드 원본 삭제로 이어질 수 있습니다.

## 이전 변경 사항: v0.8.2 → v0.9.0

- `src/workspace/useWorkspaceModel.ts`: React Hooks가 화면 전환, 폴더 선택·제외·펼침, 업로드 상태 복원, 결과, 개별·전체 재시도, 알림 페이지네이션, 알림 상세, 검색/파일 위치 검증, 자동 동기화 상태를 관리
- `src/workspace/model.ts`: TypeScript 타입과 상태 계산 보조 함수
- `src/workspace/Pages.tsx`: 9개 작업실 화면을 **상태 기반 React 컴포넌트**로 렌더링
- `src/Workspace.tsx`: React Context 연결, 사이드바·툴바·모달·토스트, 다크모드 연결
- `src/types.ts`: Electron `window.koko` IPC API 반환값/입력값 타입 보강
- `preload.ts`: React 초기화 전 도착한 **알림 상세 ID 버퍼링**으로 알림 클릭 누락 방지
- `renderer/react-workspace.css`: 기존 v0.8.2 색상/레이아웃 유지용 React 상태 컴포넌트 스타일
- 이전 `src/workspace/controller.ts`, `theme-controller.ts`, 정적 페이지 파일, 미사용 작업실·인증 레거시 HTML/JS는 제거
- 펫의 이미지 표시 복구, 로그인 UI 및 Electron Main 파일 동기화·업로드 코드는 기존 v0.8.2에서 유지

## 작업실 상태 책임

```
React 상태 + TypeScript (Renderer)
    ├── 파일 트리/제외 설정 → 상태 기반 UI
    ├── 검색 결과/파일 열기 가능 여부 → 비동기 검증 + 오래된 요청 차단
    ├── 알림 목록/읽음/상세 → 페이지 단위 API 상태
    └── 업로드 상태/분석 결과 → IPC 구독/세션 복원/폴링
             │
             ▼ contextBridge (preload)
Electron Main (TypeScript 원본 → JavaScript 빌드, 신뢰 경계)
    ├── 실제 업로드 세션/파일 변경 감지/동기화/영구 삭제 안전장치
    ├── SHA-256 파일 검증/Windows 탐색기 파일 위치 열기
    └── OAuth, 팀 백엔드/R2/AI API
```

AI 상태 `ready`만 최종 완료입니다. `uploaded`/`processing`은 중간 상태입니다. 파일 위치 열기는 **현재 기기의 경로·문서 버전·SHA-256이 검증된 경우에만** 가능하며, 다른 기기의 문서는 클라우드 다운로드를 이용합니다.

## 테스트 및 한계

- v0.9.0 제작 당시 `npm test` **83개 통과** (구조·API 로직·기존 자동 동기화 테스트 및 신규 React/IPC 회귀 테스트 포함)
- TypeScript/TSX 구문 검사 통과. 추가로 **임시 최소 타입 선언**을 적용한 정적 검사 통과(실제 React 타입 패키지로 진행한 정식 `npm run typecheck`와는 다름)
- **v0.9.1 신규 테스트 12개 포함 총 95개 자동 테스트 통과.**
- **아직 미검증:** 실제 `npm install`, React/Vite 빌드, 공식 React 타입 패키지 기반 typecheck, Windows Electron 창/펫 클릭, 백엔드/R2/AI 통합 및 실서버 DELETE
- 백엔드 `retry-failed` 실제 응답 계약은 최신 팀 서버에서 확인이 필요합니다.
- 완전히 동일한 픽셀/사용자 흐름을 보장하려면 Windows에서 기존 v0.8.2 화면과 비교하는 GUI 회귀 검증이 필요합니다.

## GitHub

`node_modules/`, `.env`, 토큰/비밀번호, 로컬 DB, 빌드 결과는 업로드하지 않습니다. 첫 `npm install` 후 생성되는 **`package-lock.json`은 반드시 `npm run check`로 검증하고 커밋**해 주세요. 이 ZIP에는 실제 패키지 레지스트리 접속 없이 생성된 잠금 파일을 넣지 않았습니다.

현재 실제 팀 저장소의 `feature/koko-frontend` HEAD와 직접 병합한 결과물이 아니라 이전에 제공한 v0.8.2 ZIP을 기반으로 한 전환본입니다. 팀 브랜치를 새로 파서 diff/테스트한 뒤 PR 머지를 권장합니다.
