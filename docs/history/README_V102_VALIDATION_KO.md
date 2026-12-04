# KOKO v1.0.2 — 직접 수행한 검증 및 빌드 개선

**기준:** v1.0.1 Electron + React 18 + TypeScript 소스. 기존 기능을 유지하기 위한 변경이며 React 디자인을 새로 만들지 않았습니다.

## 이번에 실제로 수정한 것
- `lib/api-client.ts`, `lib/oauth-utils.ts`, `lib/entry-route.ts`, `lib/demo-mode.ts`, `lib/theme-preferences.ts`, `lib/token-store.ts`, `lib/loopback.ts`를 독립된 `strict: true`, `noImplicitAny: true` 검사 대상으로 설정하고 타입을 보강했습니다.
- `tsconfig.core-strict.json` 및 `npm run typecheck:core`를 추가했습니다. **전체 Electron 소스는 아직 `strict: false`**이므로 `main.ts`, `preload.ts`, 업로드·동기화 전체의 엄격 타입 검사까지 완료한 것이 아닙니다.
- `npm run build:ui` 후 React 펫·로그인·작업실 HTML과 실제 빌드 JS/CSS 파일의 존재를 검사하도록 `scripts/verify-renderer-build.cjs`를 연결했습니다.
- Windows 및 Ubuntu에서 의존성을 설치하고 TypeScript·Vite·테스트를 수행하는 `.github/workflows/koko-build.yml`을 추가했습니다. **워크플로는 GitHub에서 실행해야 하며 여기서 실행 결과를 확보한 것은 아닙니다.**

## 직접 검증한 범위
- 기준 v1.0.1의 자동 테스트 **104개 통과**, Electron Main/Preload/서비스 `tsc` 변환 성공.
- 새로운 7개 핵심 모듈 엄격 TypeScript 검사 성공 (`tsc -p tsconfig.core-strict.json --noEmit`).
- `npm view react@18.3.1`의 네트워크 접근이 `EAI_AGAIN`으로 실패. 필요한 React 18·Vite 패키지 설치 불가.
- `npm run build:ui`는 `vite: not found`로 실패. **정식 UI 빌드 성공, React 화면 실행, Windows Electron GUI 구동까지 검증한 상태가 아닙니다.**
- 파일 자동 삭제와 실제 API/R2 연동은 테스트용 계정·서버에서 별도 통합 검증이 필요합니다.

## Windows 검증 방법

`package.json`이 있는 `KOKO_WORK` 폴더에서 CMD를 열고 실행하세요.

```bat
npm install
npm run typecheck:core
npm run check
npm run demo
```

`npm run check`가 통과한 뒤 `npm run demo`에서 코코 펫 이미지 표시·클릭·작업실 진입을 확인하세요. 실제 서버 연결(`npm start`)과 파일 동기화 삭제 테스트는 별도로 진행해야 합니다.

> **GitHub 주의:** 이 ZIP에는 npm 설치로 생성한 `package-lock.json`이 없습니다. 먼저 Windows에서 `npm install`을 성공시켜 lockfile을 생성하고 이를 GitHub에 함께 커밋하면, 이후 CI에서 `npm ci`로 재현 가능한 설치가 가능합니다. `.gitignore`의 `node_modules/`는 유지하세요.
