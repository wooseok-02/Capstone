① 개발 환경 진입
cd /Users/mac/Capstone/ai
source ~/venvs/pet/bin/activate



② DB 연결
기존 Makefile을 사용합니다.
make tunnel
make tunnel-status
make test-db

이미 SSH 터널이 연결되어 있다면 중복으로 실행할 필요는 없습니다.




③ 검색 대상 문서 확인
DBeaver에서 다음 SQL을 실행합니다.
SELECT DISTINCT
    user_id,
    document_version_id
FROM public.chunks;

검색 기준으로 사용할 문서의 사용자 ID와 문서 버전 ID를 확인합니다.



④ CLI 실행
검색 실행 명령어 생성기
""" ->
python -m service.similarity_search \
  --user-id "12" \
  --document-version-id "2f35d639-da9f-4c74-9381-372f226de77d"
"""