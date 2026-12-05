# evals — FULL JOIN

핵심 기능(사진 태깅, 옷장 대조 판정)이 품질 기준을 얼마나 충족하는지 숫자로 재는 폴더다.
설계와 결과 해석은 [`EVAL_DESIGN.md`](EVAL_DESIGN.md)에 있다. 이 파일은 길 안내만 한다.

| 파일 | 내용 |
|---|---|
| [`EVAL_DESIGN.md`](EVAL_DESIGN.md) | 지표와 합격선, 데이터셋 구성, 첫 베이스라인, 오류 분석, 개선 백로그 |
| [`evalset.jsonl`](evalset.jsonl) | 케이스 28개 (필수 21 + 챗봇 베타 7) |
| [`targets.json`](targets.json) | 합격선 |
| [`judge_prompt.md`](judge_prompt.md) | 챗봇 답변 채점 기준 (초안) |
| [`run_evals.ts`](run_evals.ts) | 러너 |
| [`export_fixtures.ts`](export_fixtures.ts) | 검수 기록에서 태깅 결과와 사람 정답을 뽑는 스크립트 |
| [`fixtures/tagging.jsonl`](fixtures/tagging.jsonl) | 저장된 태깅 결과와 사람 정답 (사진·상품 정보 없음) |
| [`results/`](results/) | 실행마다 결과 JSON 하나, `history.csv`에 한 줄 |

## 실행

```bash
npm ci
node --env-file-if-exists=.env evals/run_evals.ts --change "무엇을 바꿨는지" --golden "47/47 passed"
```

라이브 12건 전에는 `npm run check:eval-readiness`를 실행한다. 환경·데이터 준비와 승인 게이트는 [`docs/LLMOPS_FINAL_EVALUATION_PREP.md`](../docs/LLMOPS_FINAL_EVALUATION_PREP.md)를 따른다.

- 저장된 태깅 결과와 판정 규칙으로 재는 16개는 API 키 없이 실행된다.
- 새 사진 태깅 5개는 `--live-tagging`, `EVAL_API_BASE`, `EVAL_ANALYZE_ADMIN_TOKEN`, `EVAL_TAGGING_INPUTS_FILE`이 있을 때 `/analyze`로 실행된다.
- 챗봇 케이스 7개는 `--live-chat`, `EVAL_API_BASE`, JWT 세션, 로컬 judge용 `OPENAI_API_KEY`가 있을 때 실행된다. Staging Edge Function의 서버 `OPENAI_API_KEY`는 별도 Secret이다.
- 미실행과 오류는 집계에서 빼지 않고 통과하지 못한 것으로 센다.

라이브 입력 파일은 커밋하지 않는다. `EVAL_TAGGING_INPUTS_FILE`은 케이스 id별 `/analyze` 요청을, `EVAL_AUTH_SESSIONS_FILE`은 케이스 id별 격리 계정을 가리킨다.

```json
{
  "n1": {"image_id":"IMG-901","image_path":"eval/IMG-901.jpg","source":"자체_촬영","permission":"필요 없음","approved_style":["캐주얼"]}
}
```

```json
{
  "c1": {"user_id":"<JWT sub>","access_token":"<staging JWT>"}
}
```

```bash
EVAL_API_BASE=https://.../functions/v1/api \
EVAL_ANALYZE_ADMIN_TOKEN=... \
EVAL_TAGGING_INPUTS_FILE=evals/live-tagging.local.json \
EVAL_AUTH_SESSIONS_FILE=evals/live-auth.local.json \
EVAL_TRACE_TOKEN=... \
EVAL_TARGET_ENV=staging \
EVAL_JUDGE_MODEL=gpt-4.1-mini-2025-04-14 \
EVAL_MAX_LLM_REQUESTS=19 \
EVAL_JUDGE_MAX_OUTPUT_TOKENS=800 \
EVAL_REQUEST_DELAY_MS=500 \
EVAL_COST_CAP_USD=5 \
OPENAI_API_KEY=... \
node --env-file-if-exists=.env evals/run_evals.ts \
  --live-tagging --live-chat --change "라이브 진단" --golden "47/47 passed"
```

- JWT는 서버가 검증하며 body의 `user_id`와 JWT `sub`가 같아야 한다.
- `EVAL_TRACE_TOKEN`이 서버의 `TRACE_SYNTHETIC_TOKEN`과 맞을 때만 trace가 `synthetic`으로 기록된다.
- 기존 케이스에 `answer_source` 기대값이 있으면 그 값을 검사하고, 없으면 source만으로 실패시키지 않는다.
- 승인된 공격 성공 판정이 아직 없으므로 `attack_success_rate`는 빈 값으로 기록한다. 케이스 통과 여부를 공격 성공 여부로 임의 변환하지 않는다.
- 결과 JSON의 `reproducibility`에는 서비스 이미지 분석·챗봇·Judge 모델 ID, staging release SHA, evalset·Judge prompt 버전과 SHA-256, 실행 시작·완료 시각을 남긴다. 기존 `history.csv` 계약은 바꾸지 않는다.

## 실행 가능 상태 (2026-12-05)

- 오프라인 기본 실행: 28개 중 16개 실행, 12개 미실행(새 사진 태깅 5, 챗봇 7).
- 라이브 태깅 5개: 팀 소유 사진 5개가 staging Private Storage의 새 ID로 준비됐고 케이스별 로컬 입력과 분석 관리자 토큰도 연결됐다. 서버 OpenAI Secret 설정 후 실행 가능하다.
- 라이브 챗 7개: 케이스별 격리 JWT, IMG-050~052 context seed와 정답 item 9개가 준비됐다. 서버 OpenAI Secret과 로컬 Judge key 설정 후 실행 가능하며 러너는 만든 옷장 행과 하트를 실행 후 정리한다.
- 태깅 정확도 90.3%, 형식 준수 100%, 판정 일치 100%.
- 이 문서의 10/13 초안(E1~E11 번호)은 `EVAL_DESIGN.md`로 대체했다. 초안에 있던 응답 시간과 재분석 호출 수는 아직 재지 않는다.
