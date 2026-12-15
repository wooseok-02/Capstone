# KOKO v0.8.1 — 데스크톱 펫 이미지/클릭 오류 수정

## 원인
React 전환판 v0.8.0은 `renderer/pet-react.html`에 `<div id="root"></div>`를 추가했지만, 기존 `pet.css`에는 `#root` 높이 지정이 없었습니다. `#pet-surface`와 절대 위치 `#pet`이 0높이 부모를 기준으로 배치되면 고양이가 창 위쪽/밖으로 이동하고 클릭할 수 없습니다. `assets/koko-pet.png` 원본 파일은 존재했습니다.

## 해결
1. `renderer/pet.css`: `#root`에 `width:100%;height:100%;min-height:100%`를 지정하고 대체 이미지 스타일 추가.
2. `src/Pet.tsx`: 이미지 로드 실패 시 원본 상대 경로로 재시도하고, 그래도 실패하면 클릭 가능한 고양이 대체 UI 표시. 렌더링 확인 뒤 IPC로 펫 준비 상태 전달.
3. `main.js`: React 빌드 HTML이 없거나 로드가 실패할 경우 기존 `renderer/pet.html` 복구. React 화면이 표시되지 않으면 일정 시간 뒤 동일 창에서 복구. 기본 경로는 여전히 React+TypeScript.
4. `preload.js`, `src/types.ts`: 렌더링 준비 완료를 확인하는 제한된 IPC 추가.
5. `test/pet-visibility-regression.test.js`: 4개 회귀 테스트 추가.

## Windows에서 실행

반드시 **v0.8.1 ZIP 전체를 새 폴더에 압축 해제**하세요. 이전 `renderer/react-dist`나 `node_modules`를 복사하지 마세요.

```bat
npm install
npm test
npm run demo
```

Windows에서 기존 앱이 트레이에 남아 있다면 완전히 종료한 뒤 실행하세요. 첫 설치 시 인터넷 연결이 필요합니다. 실제 백엔드 연결은 `npm start`입니다.

### 그래도 코코가 보이지 않으면

```bat
set ELECTRON_ENABLE_LOGGING=1
npm run demo
```

CMD에 표시되는 오류 로그를 확인해 주세요. `npm run build:ui`가 실패하면 React 화면이 생성되지 않습니다. `npm run demo`는 빌드 성공 후 Electron을 실행하므로 npm 설치/빌드 오류를 먼저 해결해야 합니다. 단순히 `electron . --koko-ui-demo`를 직접 실행하는 경우 빌드가 없어도 레거시 펫 복구가 가능하도록 했습니다.

## 검증
- 기존 66개 + 신규 4개 = **70개 Node.js 자동 테스트 통과**.
- `node --check`로 Electron 메인/프리로드 JavaScript 문법 확인.
- 원본 펫 이미지(1312×1199 RGBA)가 ZIP에 존재함을 확인.
- **React/Vite 최종 빌드, 실제 Windows 펫 창 표시와 실제 클릭 동작은 아직 검증하지 못했습니다.** 현재 환경에서 npm 레지스트리 접속 오류(`EAI_AGAIN`)가 발생해 필수 의존성을 설치하지 못했습니다. 따라서 결과물은 코드 수준 수정/검증본이며, PC에서 `npm run demo`를 실행해 확인해야 합니다.

## 코드 수정 범위
`main.js`, `preload.js`, `src/Pet.tsx`, `src/types.ts`, `renderer/pet.css`, `package.json`, README, 테스트. 업로드·동기화·삭제·검색·알림 API 로직은 변경하지 않았습니다.
