# KOKO v0.7.3 — 알림 UI Vite/Rollup 빌드 오류 수정

## 원인
`npm run build:electron`이 Electron Main용으로 `lib/notification-pagination.ts`를 CommonJS 파일 `lib/notification-pagination.js`로 컴파일합니다. React 화면에서 `../../lib/notification-pagination`처럼 확장자를 생략하면 Vite/Rollup이 생성된 `.js`를 먼저 해석할 수 있습니다. 해당 JavaScript는 CommonJS이므로 `NOTICE_PAGE_SIZE` 등의 이름 있는 ESM 내보내기를 분석하지 못하는 오류가 발생할 수 있습니다.

## 변경 파일
- `src/workspace/useWorkspaceModel.ts`
- `src/workspace/Pages.tsx`
- `tsconfig.json`
- `test/notification-vite-resolution.test.js` (회귀 테스트)

React UI의 공유 모듈 import에 `.ts`를 명시하고 `tsconfig.json`에 `allowImportingTsExtensions: true`를 추가했습니다. Electron의 CommonJS 실행용 JavaScript 생성 방식, 파일 업로드·동기화 로직은 변경하지 않았습니다.

## Windows 실행
`KOKO_WORK` 폴더에서 아래를 순서대로 실행하세요.

```cmd
npm run check
npm run demo:notifications
```

`npm run check`에는 Electron 컴파일 이후 React/Vite 실제 빌드가 포함되어 있어 같은 종류의 문제가 재발하면 검출할 수 있습니다. 이번 수정본의 Windows Electron GUI 실행 및 정식 UI 빌드는 해당 컴퓨터에서 다시 확인해야 합니다.

기존 KOKO 설치 폴더를 수정하려면 패치 ZIP의 동일한 상대 경로 파일 4개를 덮어쓰면 됩니다. 기존 `node_modules`, 서버 설정, 사용자 데이터는 보존하세요.
