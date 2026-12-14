# Knowledge Pet — AI 테스트 및 운영 명령어

기준일: 2026-12-12 · AI 개발자용. 아래 명령은 기존 Makefile, 테스트 파일, 배포 설정 및 개발 기록 기준이다. 새로 실행한 결과는 아니다.

## 1. 상황별 빠른 참조

| 상황 | 명령 | 확인 사항 |
|---|---|---|
| 개발 시작 | `cd /Users/mac/Capstone/ai` → `source ~/venvs/pet/bin/activate` | pet 환경 |
| 로컬 DB 연결 | `make tunnel` | SSH 터널 생성 |
| 터널 상태 | `make tunnel-status` | SSH 연결 유지 |
| 터널 종료 | `make tunnel-stop` | 로컬 터널 종료 |
| DB 및 벡터 검증 | `make test-db` | 연결 및 384차원 벡터 왕복 |
| 문서 처리 테스트 | `make test-local` | 기존 임베딩 파이프라인 |
| API 응답 테스트 | `python -m pytest test/test_upload_api.py -v` | 5개 테스트 |
| 전체 회귀 테스트 | 아래 3절 | 기존 33개 테스트 |
| 검색 후보 확인 | 아래 4절 | Top-3 원문 및 점수 |
| 로컬 API 시작 | `python -m uvicorn api.upload:app --host 127.0.0.1 --port 8000` | localhost Swagger |
| Modal 개발 서버 | `modal serve modal/modal_app.py` | 개발용 URL; Ctrl+C 종료 |
| Modal 정식 배포 | `modal deploy modal/modal_app.py` | 기존 앱 업데이트 |
| 배포 앱 목록 | `modal app list` | capstone-ai deployed |
| Secret 목록 | `modal secret list` | 환경 및 SSH Secret 존재 |
| Proxy Token 목록 | `modal workspace proxy-tokens list` | 토큰 ID 및 Scoped 여부 |

## 2. 로컬 개발 환경 / DB

```bash
cd /Users/mac/Capstone/ai
source ~/venvs/pet/bin/activate
make tunnel
make tunnel-status
make test-db
```

기존 확인: DB 테스트 2개 통과(사용자 보고). 로컬 DB는 127.0.0.1:15432를 사용하고 원격 PostgreSQL로 포워딩한다. Modal은 자체 SSH 터널을 사용하므로 Mac의 터널을 유지할 필요가 없다.

## 3. 기능별 테스트 및 회귀 검증

```bash
make test-local
python -m pytest test/test_candidate_selection.py -v
python -m pytest test/test_similarity_search.py -v
python -m pytest test/test_relation_analysis.py -v
python -m pytest test/test_notification.py -v
python -m pytest test/test_upload_api.py -v
```

| 테스트 | 검증 범위 | 마지막 확인 |
|---|---|---|
| candidate_selection | 임계값, 빈 후보, Top-1 선별 | 7개 |
| similarity_search | 검색 서비스의 빈 결과 등 | 1개 |
| relation_analysis | 관계 판별 결과 검증, 재시도, 실패 처리 | 9개 |
| notification | 근거 원문 검증, 알림 조립, null 처리 | 11개 |
| upload_api | 정상/실패/알림 포함 응답, 검색·LLM 실패 시 null | 5개 |

회귀 테스트(필요한 DB 터널을 먼저 연결):

```bash
make tunnel
python -m pytest \
  test/test_candidate_selection.py \
  test/test_similarity_search.py \
  test/test_relation_analysis.py \
  test/test_notification.py \
  test/test_upload_api.py -v
```

기대 기준: 33 passed (사용자 완료 보고 기준, 최신 전체 로그 별도 미확보). Mock 기반 응답 테스트는 실제 R2·OpenAI·DB 전체 연동을 보증하지 않는다.

전체 테스트 탐색 및 실행:

```bash
python -m pytest --collect-only -q test/
make test
```

`make test`는 기존 Makefile에서 SSH 터널을 연결하고 test/ 전체를 실행한다. 실제 외부 API 호출, 비용, 공용 DB 쓰기 여부를 테스트 소스에서 먼저 확인하고 전용 테스트 데이터로 실행한다. 실제 LLM 테스트는 기존 3/4 통과, similar 사례 1건 보류. 파일명이 확인되지 않아 임의로 명령을 만들지 않았다.

## 4. 실제 DB 검색 결과 확인 (읽기 전용)

```bash
make tunnel
python -m service.similarity_search \
  --user-id "USER_ID" \
  --document-version-id "DOCUMENT_VERSION_ID"
```

USER_ID는 실제 테스트 사용자 정수, DOCUMENT_VERSION_ID는 이미 청크가 저장된 UUID로 교체. rank, similarity_score, source.chunk_text, related.chunk_text, related.document_version_id, candidate_query_ms, total_ms 확인. 개발자용 Top-3는 청크 기준이며 서비스용 최종 후보는 최대 1개. 임시 임계값 0.985는 검증된 운영 기준이 아니다.

DBeaver에서 실제 요청 버전의 저장 여부를 확인한다(바인딩 값 지정):

```sql
SELECT document_version_id, COUNT(*) AS chunk_count,
       MIN(vector_dims(embedding)) AS min_dim,
       MAX(vector_dims(embedding)) AS max_dim
FROM public.chunks
WHERE user_id = :user_id
  AND document_version_id = :document_version_id
GROUP BY document_version_id;
```

응답 chunk_count와 DB 수를 비교하고 차원 384 확인. 공용 DB에서 삭제/재색인/대규모 전체 청크 쌍 비교는 임의 실행하지 않는다.

## 5. 로컬 API / Modal 배포

로컬:

```bash
make tunnel
python -m uvicorn api.upload:app --host 127.0.0.1 --port 8000
```

Swagger: http://127.0.0.1:8000/docs. 실제 /upload는 유효한 문서 버전·R2 URL을 이용하며 DB에 쓸 수 있다. 테스트 전용 사용자 사용.

Modal:

```bash
modal serve modal/modal_app.py
# 개발 서버 확인 후 Ctrl+C
modal deploy modal/modal_app.py
modal app list
modal secret list
```

정식 배포는 기존 capstone-ai를 갱신하므로 통합 테스트 중에는 팀과 조율한다. 개발 URL에도 인증을 유지한다. 서버 시작 로그 `[SSH] Tunnel connected`, `[DB] PostgreSQL connected` 확인. 로그는 Modal 앱 대시보드에서 확인한다. 현재 CPU 2, RAM 4096MB, min 0/max 1, timeout 1200 설정 기준이며 실제 HTTP 요청 허용 시간은 별개로 확인한다.

기존 `make test-compare`는 이전 임베딩 비교 테스트 실행 명령이다. 현재 인증과 변경된 Upload 계약에 대응하는지 확인 전에는 실행 결과를 최신 서비스 성능으로 사용하지 않는다.

## 6. 정식 서버 인증 스모크 테스트

Base URL: https://wooseok-02--capstone-ai-fastapi-app.us-east.modal.run

인증 없는 요청은 401 기대:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' \
  https://wooseok-02--capstone-ai-fastapi-app.us-east.modal.run/openapi.json
```

로컬 `.env`에 새 발급 토큰을 AI_MODAL_KEY, AI_MODAL_SECRET, AI_BASE_URL로 저장했다면 다음 명령으로 노출 없이 요청한다. `.env`를 쉘 코드로 실행하지 않는다.

```bash
python - <<'PY'
from dotenv import dotenv_values
import urllib.request
import urllib.error
cfg = dotenv_values('.env')
req = urllib.request.Request(
    cfg['AI_BASE_URL'].rstrip('/') + '/openapi.json',
    headers={'Modal-Key': cfg['AI_MODAL_KEY'],
             'Modal-Secret': cfg['AI_MODAL_SECRET']},
)
try:
    with urllib.request.urlopen(req, timeout=120) as res:
        print(res.status)
except urllib.error.HTTPError as e:
    print(e.code)
except urllib.error.URLError as e:
    print('Connection failed:', e.reason)
PY
```

기대: 200. 401이면 토큰 ID/Secret, main 환경 권한을 확인. Scoped 토큰에 필요한 권한은 `modal workspace proxy-tokens allow <TOKEN_ID> main` (관리 권한 필요). 실제 토큰은 Git, 채팅, 프론트엔드, 로그에 남기지 않는다. 이미 노출된 토큰과 DB 자격증명은 교체 여부 확인. 인증된 OpenAPI 200은 실제 /upload 성공을 의미하지 않는다.

## 7. 실제 서비스 통합 테스트 (팀)

| 상황 | 확인 항목 |
|---|---|
| 최초 문서 저장 | R2 및 버전 등록 → AI 호출 → chunks 저장 → 정상 응답 |
| 동일 내용의 별도 문서 | 검색 및 알림 반환 사례 확보 → 알림 DB 저장 → 펫 표시 → 근거 및 원본 열기 |
| 무관 문서 | 저장 성공, 무관 판정 시 알림 없음 |
| 잘못된 URL | HTTP 500 및 백엔드 실패 처리 |
| 잘못된 인증 | HTTP 401, AI 접근 차단 |
| 사용자 분리 | 다른 사용자 기록이 검색·알림에 포함되지 않음 |
| 재요청 및 타임아웃 | 청크 및 알림 중복 여부, 저장 완료 여부 확인 |

정확한 요청/응답은 Upload_API.md 및 인증된 OpenAPI 참조. 테스트는 실제 프론트 저장 기능에서 시작하며 전용 계정·문서를 사용한다. 관계 판정은 기대 결과이지 보장값이 아니다. 로그 및 DB 수, HTTP 상태, 알림 여부, 처리 시간을 기록한다.

## 8. 성능 평가 (통합 완료 후)

- 현재 코드 및 모델, 임계값, 데이터셋을 기준선으로 고정한다.
- 검색 품질: 정답 관련 문서가 Top-1/Top-3에 포함되는지, 무관 문서 알림 비율, 관계 분류 및 근거 정확성.
- 속도: 콜드/웜 시작 분리, 다운로드·로드·청킹·임베딩·저장·검색·LLM·전체 소요 시간, 파일 크기/형식별 p50/p95(충분한 반복 측정 시).
- 비용 및 안정성: LLM 호출 수, 실패율, 타임아웃, 중복 저장, SSH 터널 복구.
- RAG_TUNING.md의 기존 실험 가이드 활용. 평가용 명령/자동 측정 스크립트는 아직 새로 만들지 않았으며 다음 개발 작업에서 구현한다.

## 9. 검증 상태 및 주의

2026-12-12: 로컬 기능 테스트, Modal 개발 환경 DB 연결 및 Swagger, 정식 인증 401/200 확인. 실제 정식 /upload E2E 및 프론트 알림 표시는 미확인. 토큰 교체 및 최신 응답 스키마 대조 여부도 미확인. 본 문서는 운영 가이드이며 전체 테스트를 재실행하지 않았다.
