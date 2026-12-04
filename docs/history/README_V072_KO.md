# KOKO v0.7.2 — 다크모드 초기화 실행 오류 수정

## 이번 수정
- `main.js`의 Electron 구조 분해 import에 `nativeTheme`을 추가했습니다.
- v0.7.1에서 다크모드를 불러오는 과정에 `nativeTheme is not defined` 오류로 앱이 종료되던 문제를 수정했습니다.
- 동일 문제가 다시 생기지 않도록 회귀 테스트 1개를 추가했습니다.
- 업로드·검색·알림·자동 동기화 기능 및 다크모드 디자인은 변경하지 않았습니다.

## Windows 실행
1. ZIP을 새 폴더에 압축 해제합니다. 프로젝트 루트는 `KOKO_WORK`(package.json 위치)입니다.
2. 그 폴더에서 CMD를 열어 `npm install` 또는 `npm ci`를 실행합니다.
3. `npm test`로 자동 테스트를 확인합니다.
4. 백엔드 없이 UI를 보려면 `npm run demo`, 실제 서버 연결은 `npm start`를 실행합니다.

이미 v0.7.1의 의존성 설치가 끝난 PC라면, 원칙적으로 `main.js`만 교체하고 `npm run demo`를 다시 실행해도 이 오류가 해결됩니다. 다만 v0.7.2 전체 소스 폴더를 사용하는 것이 좋습니다.

## `npm audit` / 설치 스크립트 경고
- `17 vulnerabilities`는 npm 의존성 보안 경고이고, `nativeTheme is not defined`와 직접적인 원인이 다릅니다.
- 정확한 취약점 목록은 `npm audit`로 확인해 주세요. 이번 변경은 의존성 업그레이드/취약점 자동 수정을 포함하지 않습니다.
- `npm audit fix --force`는 메이저 버전 등 호환성이 깨지는 변경을 유발할 수 있으므로 바로 실행하지 마세요.
- `npm warn allow-scripts`는 `electron-winstaller`의 설치 스크립트 승인 관련 경고입니다. 이번 실행 오류와는 별도이며, 스크립트 사용 필요성과 패키지 신뢰성을 검토한 뒤 승인하세요.

## 검증 상태
- `node --test` 전체 자동 테스트 검증 (신규 회귀 테스트 포함).
- 실제 Windows Electron GUI, 팀 API/R2 서버 구동은 별도 확인이 필요합니다.
- GitHub 저장소에는 자동으로 커밋/푸시하지 않았습니다.
