<div align="center">

<img src="docs/assets/koko.png" width="210" alt="KOKO" />

# KOKO

### 잊고 있던 기록이, 당신을 먼저 찾아옵니다.

당신의 과거와 현재를 연결하는 데스크톱 AI 기록 도우미

[서비스 소개](#서비스-소개) · [주요 기능](#주요-기능) · [사용 방법](#사용-방법) · [시작하기](#시작하기)

</div>

---

## 서비스 소개

분명 전에 정리했던 내용인데, 어디에 저장했는지 기억나지 않았던 적 있나요?

공부하며 남긴 기록, 프로젝트를 진행하며 작성한 문서, 오랫동안 쌓아온 노트.

소중한 기록들은 시간이 지나면서 잊히고, 우리는 같은 내용을 다시 찾아보고 다시 작성하곤 합니다.

**KOKO는 잊고 있던 기록을 발견하고, 지금의 작업과 연결해 줍니다.**

기존 편집기와 작업 환경은 그대로 유지하세요. 새로운 기록을 남기는 순간, KOKO가 관련된 과거 기록을 찾아 알려드릴게요.

<div align="center">
  <img src="docs/assets/workspace.png" width="95%" alt="KOKO 작업실 실제 실행 화면" />
  <p><sub>기록이 이어지는, 나의 작업실</sub></p>
</div>

---

## 주요 기능

### 📂 흩어진 기록을 하나로

컴퓨터에 저장된 학습 노트, 프로젝트 문서, 아이디어를 연결하세요. KOKO는 선택한 폴더의 문서를 분석하며, 새로운 기록과 변경된 내용을 탐색에 활용합니다.

### 🔔 잊고 있던 기록을 먼저 발견해요

평소처럼 문서를 작성하고 저장하세요. 관련 있는 과거 기록이 발견되면 KOKO가 먼저 찾아와 알려줍니다. 필요한 순간에 직접 검색하지 않아도 기록을 다시 만날 수 있어요.

### 🧩 기록 사이의 관계를 이해해요

단순히 비슷한 문서를 찾는 데 그치지 않습니다. 내용이 유사한지, 반복되는지, 서로 충돌하는지 판단해 기록의 관계를 알려줍니다.

### 🔍 정확한 파일명이 기억나지 않아도 괜찮아요

기억나는 내용이나 궁금한 주제로 검색하세요. 문서의 의미를 바탕으로 관련 기록을 찾아 원문 근거와 추천 이유를 제공합니다.

### 📑 왜 관련된 기록인지 확인할 수 있어요

추천 이유와 실제 원문 구절을 확인하고, 연결된 문서를 직접 열어보세요. AI의 추천을 그대로 받아들이는 대신, 근거를 보고 스스로 판단할 수 있습니다.

### 🐾 당신의 작업 환경에 함께해요

<div align="center">
  <img src="docs/assets/desktop-pet.png" width="330" alt="바탕화면에서 함께하는 KOKO" />
</div>

KOKO는 데스크톱에 머무르는 작은 친구입니다. 새로운 편집기나 기록 방식을 강요하지 않고, 익숙한 작업 환경에서 필요한 순간에 기록을 연결해 줍니다.

---

## 사용 방법

| 01 | 02 | 03 | 04 |
| :---: | :---: | :---: | :---: |
| **기록 연결** | **평소처럼 작업** | **관련 기록 발견** | **다시 활용하기** |
| 분석할 폴더를 선택하세요. | 기존 편집기로 기록을 남기세요. | KOKO의 알림을 확인하세요. | 연결 이유와 원문을 확인하세요. |

<div align="center">

**새로운 기록 습관을 만들 필요는 없어요.**

지금까지 해왔던 방식 그대로, KOKO와 함께 시작하세요.

</div>

---

## 시작하기

<!-- 배포 주소가 준비되면 이 위치에 다운로드 및 시연 영상 링크를 추가하세요. -->

1. KOKO 데스크톱 앱을 실행합니다.
2. 소셜 로그인으로 서비스에 접속합니다.
3. 분석하고 싶은 로컬 폴더를 등록합니다.
4. 문서 분석이 완료되면 알림과 검색 기능을 이용할 수 있습니다.

> KOKO는 사용자가 선택한 폴더를 대상으로 기록을 분석합니다. 현재 버전은 등록 문서의 저장 및 AI 분석에 외부 서버를 이용합니다.

---

## KOKO의 기술

KOKO는 데스크톱 애플리케이션, 서비스 서버, AI 문서 분석 서버로 구성됩니다.

```mermaid
flowchart LR
    F["Desktop App<br/>Electron · React"] <-->|"API"| B["Service Server<br/>FastAPI"]
    B <-->|"Upload · Search"| A["AI Server<br/>LangChain · Modal"]
    F -->|"원본 업로드"| R[("Cloudflare R2")]
    A -->|"원본 조회"| R
    B <--> D[("PostgreSQL · pgvector")]
    A <--> D
    A <-->|"관계 판단 · 근거 생성"| L["LLM API"]
```

### AI 기록 연결

```mermaid
flowchart LR
    A["문서 로딩"] --> B["청킹"]
    B --> C["임베딩"]
    C --> D["벡터 검색"]
    D --> E["LLM 관련성 판단"]
    E --> F["근거 기반 알림 · 검색 결과"]
```

벡터 유사도 검색과 LLM의 의미적 판단을 결합하여 관련 기록을 선별합니다. 임베딩에는 Sentence Transformers를 사용하며, 최종 결과에는 원문 근거를 포함합니다.

### 기술 스택

| 영역 | 기술 |
| --- | --- |
| Desktop | Electron · React · TypeScript |
| Backend | Python · FastAPI |
| AI | LangChain · Unstructured · Sentence Transformers |
| Database | PostgreSQL · pgvector |
| Storage | Cloudflare R2 |
| AI Deployment | Modal |

<details>
<summary><strong>개발 문서 보기</strong></summary>

- [Backend](backend/README.md)
- [AI Server](ai/README.md)
- [API 명세](backend/docs/API.md)
- [DB 스키마](backend/docs/DB_SCHEMA.md)
- [AI Upload API](Upload_API.md)

</details>

---

## 더 발전하는 KOKO

- [ ] 관련 기록 추천 정확도 향상
- [ ] 기록 관계 분석 및 설명 품질 개선
- [ ] 문서 처리 속도와 서비스 안정성 개선
- [ ] 개인 기록 보안 강화 및 로컬 처리 확대 검토
- [ ] 외부 기록 서비스 연동 (Notion, Google Drive 등)
- [ ] 자동 업데이트 지원

---

## Our Team

| 최우석 | 홍정민 | 정태구 | 서우진 |
| :---: | :---: | :---: | :---: |
| Team Lead · AI | Backend | Backend | Frontend |
| 서비스 설계 · 문서 분석 | 서비스 서버 · 보안 | 서비스 서버 · 인증 | 데스크톱 앱 · UI/UX |

2026 Capstone Design · Knowledge Pet Team

---

<div align="center">

<img src="docs/assets/koko.png" width="100" alt="KOKO" />

### 기록이 이어지는, 나의 작업실.

당신의 기록이 잊히지 않도록, KOKO가 함께할게요.

</div>
