# KOKO v0.7.3 — 설정 기능 담당 분류 및 창 제어 수정 결과

작성일: 2026-12-07  |  기준: 이번 대화의 최신 재검증 ZIP (`KOKO_WORK`) 내 실제 코드

## 1. 담당 구분의 기준
- **React 프론트엔드**: 화면 및 사용자 입력, 표시 상태, 로컬 인터랙션.
- **Electron Main/Preload(로컬 앱 기능)**: 창 제어, OS 자동 실행, 로컬 설정 파일, 펫 말풍선 제어. 서버가 아니며 프론트엔드 앱 측에서 구현한다.
- **Backend**: 사용자 인증과 세션, 계정 정보, 계정 간 알림 데이터·읽음 상태, 문서 분석·검색 결과, 버전 서비스가 제공되는 경우 배포 메타데이터.

## 2. 설정 탭별 담당과 실제 구현 상태

| 설정 탭 | React 및 Electron에서 담당 | Backend에서 담당 / 필요 조건 | 실제 코드 확인 결과 |
|---|---|---|---|
| 계정 설정 | UI, 로그인 제공자·닉네임·연동 표시, 로그인 창 열기, 로그아웃 요청, 로컬 토큰 정리 | OAuth 로그인, 인증 검증·갱신, 서버 계정 정보, 로그아웃 시 서버 측 세션/토큰 무효화 정책 | `SettingsPage.tsx`는 `getState`, `logout`, `openAuth`를 사용. 이메일은 API가 제공하지 않아 현재 **'로그인 제공 정보에 없음'**으로 표시. 서버 정책까지 실제 통합 검증하지 않음 |
| 화면 테마 | 라이트/다크 UI, 즉시 적용, 기기 로컬 보관, Electron 창 간 테마 알림 | **필수 아님**. 여러 기기에서 계정별 테마 동기화를 원할 때만 서버 사용자 환경설정 API가 추가로 필요 | `toggleTheme`, `getTheme`, `setTheme` 경로 존재. 실제 재실행 검증 미완료 |
| 알림 설정 | 팝업 허용, 알림 소리/음량, 집중 모드, 조용한 시간, 미리보기 UI, 기기 내 로컬 설정 보관·억제, 펫 사운드 재생 | 알림 생성·목록·상세·읽음 상태, 사용자 계정 권한, 기기별 발신 식별자 및 문서 관련 결과 제공 | `main.ts` 로컬 설정과 `src/Pet.tsx` 오디오 코드 확인. 서버 알림 전달·다기기 동작은 미검증 |
| 프로그램 실행 설정 | Windows 시작 시 자동 실행, 닫기 시 트레이 숨김/완전 종료, 창 최소화·최대화·복원, Electron OS 제어 | **필수 아님**. 사용자 기기 프로그램 실행 정책은 서버가 제어하지 않음 | `app.setLoginItemSettings`는 Windows **패키징 설치본**에서만 활성화. 현재 데모 환경에서 자동 시작 UI 비활성화가 정상 |
| 프로그램 정보 | 앱 버전 표시, 업데이트 확인 버튼과 안내, 약관/개인정보처리방침 UI | 공식 업데이트 배포/버전 확인 서비스(운영 시), 공식 정책 문서 제공 URL 및 유지관리 | 버전은 `app.getVersion()` 기반. 현재 업데이트 서버·약관/개인정보처리방침 링크는 **미연결 안내용**이며 실제 자동 업데이트 기능이 아님 |

### 주의사항
- **백엔드 필수**와 **프론트엔드에서 구현 가능**을 혼동하지 말 것. Electron Main은 Node/OS 기능을 실행하지만 별도 원격 Backend가 아님.
- 현재 코드의 서버 데이터 통신은 실제 배포된 알림 API와 end-to-end 검증되지 않았음.
- 로컬 팝업·사운드 설정이 정상이라고 서버 알림 생성·읽음·기기별 전달까지 검증된 것은 아님.

## 3. 이번 코드 변경

1. `src/Workspace.tsx`: 왼쪽 상단에 `−` 최소화와 `□` 최대화/`❐` 복원 버튼 배치. 오른쪽 `×` 닫기는 유지. 상태 변경 구독을 통해 창을 외부에서 복원해도 UI 동기화.
2. `preload.ts`: `toggleMaximizeWorkspace`, `isWorkspaceMaximized`, `onWorkspaceMaximizedChanged`를 안전한 Electron IPC 브리지로 노출. 리스너 정리 함수 제공.
3. `main.ts`: 창 최대화/복원 IPC, 발신자 `checkWorkspaceSender` 검증, `maximize`·`unmaximize` 상태 이벤트 추가. 기존 창 최대 크기(1920×1080) 강제 제한 해제하여 모니터 가용 영역 최대화 가능.
4. `src/types.ts`: IPC 브리지 반환 타입 선언.
5. `renderer/workspace.css`: 왼쪽 창 제어 버튼 레이아웃, 클릭 영역, 키보드 포커스 표시.
6. `test/workspace-window-controls.test.js`: 창 제어 UI, 보안 검사, IPC 노출·해제 관련 회귀 테스트 3개 추가. 기존 테스트 제거/비활성화하지 않음.

## 4. 실제 검사 결과

| 명령 | 결과 | 설명 |
|---|---|---|
| `node --test` | **133 통과, 0 실패** | 단위·소스 정적 및 신규 회귀 테스트. 창의 실제 GUI 클릭 검증과 다름 |
| `npm run check:sources` | **통과** | 기존 타입스크립트 소스 검사 |
| `npm run typecheck:core` | **통과** | 핵심 TS 모듈 엄격 검사. 전체 TypeScript 검사와 다름 |
| `npm run build` | **실패** | 환경에 Electron npm 모듈 없음 (`TS2307`). npm install 시도는 시간 제한에 도달함 |
| `npm run check` | **미완료** | 필요한 의존성을 설치하지 못함 |
| Electron GUI 실행 / Windows .exe 생성 | **미검증 / 미생성** | 현재 실행 환경의 Electron 런타임·Windows 패키징 의존성 없음 |
| Backend 실서버 연동 / Git Commit 및 Push | **미수행** | 서버 접근 / 원격 Git 저장소 제공되지 않음 |

**이 ZIP은 Windows 실행파일(.exe)이 아니라 최신 변경이 반영된 전체 소스코드입니다.** 빌드 성공 또는 실제 실행을 주장하지 않습니다.

## 5. Windows에서 실제 빌드 및 패키징

Node.js 22.16+가 설치된 Windows에서 `KOKO_WORK`를 열고 다음을 순서대로 실행합니다.

```cmd
npm install
npm run check
npm run build
npm run demo
npm run demo:notifications
npm run dist:win
```

- `npm run dist:win` 성공 시 기본 출력 폴더: `KOKO_WORK\dist\`. Windows 설치 패키지는 **성공할 때만** 생성됩니다.
- `npm run demo`와 `npm run demo:notifications`는 별도 종료 후 각각 실행하여 펫·작업실 창, `−`, `□`, `❐`, `×`와 트레이 동작을 확인하세요.
- `npm install`이 실패하면 네트워크/레지스트리/프록시 설정과 패키지 오류 로그를 우선 확인하세요. 기존 `main.js` 실행으로 신규 소스 빌드를 대체하지 마세요.
- 권한 있는 팀 Git 작업 폴더에 반영한 다음 `git diff`, 테스트, 커밋/푸시, 새 Clone 검증이 추가로 필요합니다.
