# KOKO Electron v0.7.1 — 앱 전체 다크모드 ON/OFF

## 이번 변경 사항

- **설정 → 화면 테마 → 다크모드** 스위치 추가. 상단 툴바에 빠른 전환 버튼 추가.
- **로그인/계정 화면** 하단에서도 라이트/다크모드 변경 가능.
- **데스크톱 코코 펫**은 우클릭 메뉴에서 `다크모드 켜기/라이트모드 켜기` 선택 가능.
- `main` 프로세스에서 하나의 테마를 관리하며 열려 있는 작업실·로그인·펫 창에 즉시 반영.
- 앱을 종료했다가 재실행해도 선택한 모드 유지(`userData/koko-ui-theme.json`, 계정과 무관한 기기별 UI 설정).
- 적용 범위: 작업실 홈·폴더 선택·트리·업로드·분석 결과·검색·관련 기록·알림·상세 문서 대화상자·설정, 인증/계정/약관 UI, 펫 말풍선/추천 알림.
- 밝은 테마의 원래 디자인과 버튼·API·업로드·삭제 로직은 보존. 사용자별 자료나 서버 데이터를 변경하지 않음.

### 참고

- **Windows 기본 파일 탐색기·시스템 대화상자**는 운영체제 색상 설정에 따라 표시될 수 있으며, 코코 전용 CSS가 적용되지 않음.
- 코코 고양이·아이콘·소셜 로그인 브랜드 이미지는 원래 이미지와 브랜드 색상을 유지함. 이미지 자체를 어둡게 변환하지 않음.
- `node_modules`는 소스 ZIP에서 제외되어 있으므로 압축 해제 후 `npm install`로 설치.
- 앱이 실행 중이라면 트레이에서 코코를 완전히 종료한 뒤 새 버전을 실행.

## 실행

```bat
npm install
npm test
npm run demo
```

실제 백엔드 연결: `npm start`.

## 테스트

- v0.7.0의 **기존 58개 테스트 유지** + **테마 설정/복원/3개 창 연동 확인 테스트 3개 추가** = **61개 전체 통과**.
- Chromium 모의 IPC 화면 테스트: 다크/라이트 전환, 상단 버튼 및 설정 스위치 동기화, 로그인 테마 전환, 펫 투명 배경 유지 확인.
- **실제 Windows Electron GUI·팀 백엔드/R2 통합 환경에서는 미검증.** 이 UI 테마 변경은 API 계약을 변경하지 않음.

## 변경 파일

`main.js`, `preload.js`, `lib/theme-preferences.js`(신규), `renderer/theme.js`(신규), `renderer/dark-theme.css`(신규), `renderer/workspace.html`, `renderer/auth.html`, `renderer/pet.html`, `package.json`, `package-lock.json`, `test/theme-preferences.test.js`(신규), `README.md`, `README_V071_KO.md`.

기존 v0.7.0의 업로드·재시도·알림·자동 동기화 변경 사항은 [`README_V07_KO.md`](README_V07_KO.md) 참고.
