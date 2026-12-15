# KOKO v1.0.1 — TypeScript 다크모드 빌드 오류 수정

## 문제
Windows에서 `npm start` 또는 `npm run demo` 시 `npm run build:electron`에서 아래 오류로 중단:

```text
main.ts:333:3  error TS2322: Type 'string' is not assignable to type '"dark" | "light" | "system"'.
main.ts:814:5  error TS2322: Type 'string' is not assignable to type '"dark" | "light" | "system"'.
```

원인: `selectedTheme` 및 `loadTheme`의 타입이 `string`으로 확장되어, Electron `nativeTheme.themeSource`의 엄격한 허용값과 충돌했습니다.

## 수정 파일

- `main.ts` — `ThemeMode` 타입을 import하고 `selectedTheme` 변수를 `ThemeMode`로 지정
- `lib/theme-preferences.ts` — `'light' | 'dark'` 타입을 export하고 `normalizeTheme()`와 `loadTheme()` 반환 타입을 명시
- `test/theme-type-contract.test.js` — 재발 방지 회귀 테스트 신규 추가
- `package.json` — v1.0.1 버전 표기
- `README.md` — 누적 안내 업데이트

## 기존 프로젝트를 최소 수정하는 방법

기존 v1.0.0에서 의존성이 이미 설치되어 있다면 다음 **두 파일만 교체**해도 이번 `TS2322` 오류를 수정할 수 있습니다.

1. `KOKO_WORK/main.ts`
2. `KOKO_WORK/lib/theme-preferences.ts`

기존 프로젝트의 `node_modules/`, 인증 정보, 사용자 데이터는 건드리지 마세요. 새 프로젝트 ZIP을 사용할 때는 압축 해제 후 `package.json`이 있는 곳에서 명령을 실행하세요.

```cmd
npm install
npm run build:electron
npm run build:ui
npm run demo
```

또는 실제 서버 모드는:

```cmd
npm start
```

## 검증 결과 및 한계

- Electron `themeSource`의 타입을 `'light' | 'dark' | 'system'`으로 제한한 선언 환경에서 `npm run build:electron` **통과**
- 기존 기능 자동 테스트 103개 + 신규 타입 회귀 테스트 1개 = **104개 통과**
- **실제 Windows, 정식 Electron 패키지 타입을 통한 컴파일 및 Vite/UI 빌드는 이 제작 환경에서 미확인.** 사용자의 `npm start` 또는 `npm run demo` 결과로 최종 확인 필요
- `npm audit` 관련 보안 경고는 이번 수정과 무관하며 별도 관리 필요

다른 오류가 발생한다면 `npm run build:electron` / `npm run build:ui`의 로그를 각각 확인하세요.
