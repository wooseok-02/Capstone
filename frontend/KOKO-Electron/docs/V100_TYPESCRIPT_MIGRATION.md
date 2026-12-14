# KOKO v1.0.0 전체 TypeScript 전환 — 설계·검증 보고

## 범위 및 결과

- 기존 KOKO v0.9.1에서 출발. 사용자 UI는 React + TypeScript Hooks로 계속 관리.
- Electron Main: `main.js` → `main.ts`, Preload: `preload.js` → `preload.ts`.
- 서비스 모듈 10개 전부 `lib/*.ts`로 이관(인증, API, 로컬 파일 처리, 업로드, 재시도, 자동 동기화, OAuth, 테마 설정 등).
- 기존 펫 복구용 정적 HTML/JS 제거: React 전용 펫. 실패 시 사용자에게 명시적인 오류를 안내.
- 메인 프로세스/서비스의 클래스 필드 및 일부 API 매개변수 명시 타입 추가, `KokoBridge` 인터페이스로 안전한 Preload API 계약 확인.
- TypeScript 소스에 `@ts-nocheck`, `@ts-ignore` 미사용.
- **컴파일 결과 `.js`는 Electron이 실행하기 위해 필요하나 소스는 아니며 `.gitignore`에 등록.** 테스트와 배포용 빌드에서 자동 생성됨.

## 컴파일·배포 파이프라인

1. `tsc -p tsconfig.electron.json` → `.electron-build/` 아래 CommonJS 실행 코드.
2. `scripts/install-electron-runtime.cjs` → `main.js`, `preload.js`, `lib/*.js` 경로에 컴파일 출력 배치.
3. `vite build` → `renderer/react-dist/{pet,auth,workspace}-react.html`와 정적 청크.
4. `electron .` → JS 빌드 실행. `electron-builder`는 생성 JS·React UI·CSS·이미지를 포함.

`npm run typecheck`는 기존 React 렌더러의 엄격한 tsconfig와 Electron용 tsconfig를 모두 검사합니다. Electron용 설정은 **엄격 검사(`strict`) 비활성화** 상태에서 기초 타입 보강을 진행했습니다. 따라서 모든 동적 API 응답 필드가 완전하게 정적 보장되지는 않습니다. `@ts-nocheck`로 전체 검사를 우회하지는 않습니다.

## 검증

- 이 실행 환경에서 전역 `tsc 5.8.3` + Node.js 타입 및 **임시 Electron 선언 스텁**으로 Electron TS 컴파일 성공. 스텁은 ZIP에 포함하지 않으며, 실제 npm 설치 후 공식 Electron 타입을 이용해 재검증해야 합니다.
- 생성 JS를 대상으로 기존 v0.9.1 테스트 95개 전부 통과.
- 전환 전용 회귀 테스트 8개 추가하여 **총 103/103 자동 테스트 통과**.
- TypeScript 문법·Electron 메인/프리로드 JS 구문 검사 통과.
- **미검증:** 실제 npm 패키지 설치·공식 Electron 타입 검사·React Vite 프로덕션 빌드·Windows/macOS GUI·실서버/R2/API 통합 동작. npm 레지스트리에 접근하지 못해 이 단계는 수행 불가.

## 위험 및 후속 검증

- 빌드 도구와 TypeScript 공식 타입 설치 환경에 따라 추가 수정이 필요할 수 있음.
- 메인·서비스 TypeScript는 아직 `strict: false`이며 레거시 API 응답/가변 설정을 일부 느슨한 타입으로 유지. 추후 엄격한 타입 적용은 별도 개선 작업.
- 기존 JS 소스를 Git에서 제거할 때 사용 중인 팀원 브랜치의 변경 사항과 비교해야 함.
- 자동 삭제·다기기 충돌·실서버 스키마는 이전 v0.9.1과 동일한 미검증 범위를 유지.
