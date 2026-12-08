# KOKO 창 제어 버튼 우측 상단 배치 변경

- 대상: React 작업실 창 (`src/Workspace.tsx`)
- 변경: 타이틀바 **우측 상단에 `−  □  ×`** 순서로 최소화, 최대화/복원, 닫기 버튼을 한 그룹으로 배치
- 최대화 상태에서는 `□` 대신 `❐`(이전 크기로 복원) 표시
- 연결: 기존 Electron IPC (`minimizeWorkspace`, `toggleMaximizeWorkspace`, `closeWorkspace`) 그대로 사용
- 스타일: `renderer/workspace.css`에서 오른쪽 정렬, 폭 46px, 높이 35px, 닫기 버튼 hover 강조
- 검증: `node --test`, `npm run check`, `npm run build` (설치된 의존성 필요), 실제 Windows GUI 확인
- 주의: 인증 창의 기존 창 버튼과 별개로, 이번 요청의 작업실 타이틀바만 수정
