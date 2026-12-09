# FULL-JOIN

현재 목표는 소수 지인 대상 **Private Beta**다. 범위·인증·배포 기준은 [`docs/PRIVATE_BETA_POLICY.md`](docs/PRIVATE_BETA_POLICY.md)를 따른다.

Action-oriented Chatbot의 Intent, Action, 측정 및 배포 경계는 [`docs/ACTION_CHATBOT.md`](docs/ACTION_CHATBOT.md)에 정리되어 있습니다.

2026-2 AI캡스톤디자인 5팀
소프트웨어학과 202322021 최정인 jeong35@ajou.ac.kr
소프트웨어학과 202322024 조은재 sein@ajou.ac.kr

팀명은 sql의 조인 개념에서 따와 효율적이고 원활한 협업 능력을 키울 수 있도록 하겠다는 포부를 담았습니다.
동시에 팀원의 이름인 조(은재최정)인의 의미도 내포하고 있습니다.

> **설치 없이 휴대폰 브라우저에서 써 볼 수 있어요.** 순서는 [사용 방법](#사용-방법), 직접 실행·테스트는 [실행 방법](#실행-방법)·[테스트 방법](#테스트-방법)을 참고.

---

## 추구미 앱 — 나의 추구미에 빠르게 도달

> **원하는 스타일이 있는 20대 여성이, 그 스타일과 지금 옷장 사이의 거리를 좁히도록 돕는 앱**
>
> 저장한 사진을 AI가 내 옷장과 비교해, 있는 옷으로 입을 코디와 더 살 옷을 알려 준다.

### 문제 상황 및 핵심 숫자

- 인터뷰 대상 **10명 전원**이 스타일 사진을 저장하는 사용자다.
- **10명 중 7명**은 사진을 10장 저장해도 실제로 구매하거나 따라 하는 것은 2장 이하였다. (로그 1·3·4·5·6·7·10)
- **10명 중 7명**은 저장한 사진을 다시 찾는 데 시간이 걸리거나 찾지 못한 경험이 있었다. (로그 1·4·5·6·7·8·9)
- **10명 중 8명**은 사진 속 옷을 찾기 위해 이미지 검색·AI·쇼핑앱 검색 등을 사용하거나, 직접 키워드를 만들어 상품을 탐색했다. (로그 3~10)
- **10명 중 3명**은 저장한 코디를 구현할 때 가진 옷을 먼저 활용하고, 없는 아이템만 새로 찾으려 했다. (로그 6·7·9)
- 일반적인 옷 구매에서는 **10명 전원**이 가진 옷과의 조합을 고려했다. (로그 1~10)
- 설문에서도 여성 **30명 중 27명(90%)**이 옷을 구매할 때 가진 옷과의 매칭을 거의 매번 고민한다고 답했다. 이 결과는 저장 코디 상황의 직접 근거가 아니라 옷장 매칭의 중요성을 보여주는 보조 근거다.

따라서 스타일 사진을 저장한 사용자는 이를 실제 코디로 옮기기 위해 사진을 다시 찾고, 아이템을 해석하고, 가진 옷을 확인하고, 부족한 상품을 별도로 검색해야 한다. 이 과정이 연결되어 있지 않아 저장한 코디를 구체적인 착장과 구매 목록으로 옮기는 작업이 수작업으로 남아 있다.

### 우리 앱의 해결 방식

- 저장한 스타일 사진을 한곳에 모아 다시 찾을 수 있게 한다.
- AI가 사진 속 코디를 개별 아이템으로 분해하고 종류·색 등의 정보를 구조화한다.
- 사진 속 아이템과 사용자가 등록한 옷장을 자동으로 비교한다.
- 각 아이템을 **활용할 옷·비슷한 옷·새로 필요한 옷**으로 구분해 보여준다.
- 새로 필요한 아이템에는 상품 정보 또는 비슷한 상품 검색 경로를 제공한다.
- 이를 통해 사용자가 여러 앱과 옷장을 오가며 수행하던 과정을 한 화면에서 구체적인 착장과 구매 목록으로 정리할 수 있게 한다.

## 사용 방법

> 동료평가(11/11~11/18)로 써 보시는 분을 위한 안내입니다.

### 1. 앱 열기

**https://odit.expo.app**

- 아이폰은 사파리, 갤럭시 같은 안드로이드폰은 크롬으로 여는 것을 권장. 휴대폰 화면 기준으로 만들었고, 노트북 브라우저에서도 접속 가능.
- **앱처럼 쓸 수 있는 방법**
  - 아이폰: 사파리 공유 버튼 → `홈 화면에 추가`
  - 갤럭시: 크롬 오른쪽 위 `⋮` → `홈 화면에 추가` 또는 `앱 설치`
  - 아이폰은 홈 화면 아이콘으로 처음 열면 로그인 화면이 한 번 더 나옴. 같은 닉네임과 숫자를 넣기.
- 첫 화면이 몇 초 걸리면 서버가 로딩 중인 것이니 잠시 기다리거나 새로고침할 것.

### 2. 처음 시작하기

1. **튜토리얼 3장** — 한 브라우저에서 한 번만 나옴.
2. **로그인** — 닉네임(2~12글자)과 숫자 4자리.
   - 시연 환경에서는 처음 쓰는 닉네임으로 새 계정이 자동 생성된다. 이미 쓰던 닉네임은 같은 숫자로 로그인하며, 서버가 검증한 세션으로 같은 계정에 접속한다.
   - 다른 곳에서 쓰는 비밀번호는 입력하지 않는다. 계정 추가·복구는 베타 운영자에게 요청한다.
3. **내 추구미 고르기** — 스타일 11개 중 마음에 드는 것을 3개까지 고르기. 고른 스타일 사진이 피드에 먼저 노출. `나중에 고를게요`도 가능.
4. **준비 끝** — `옷장에 옷 넣으러 가기`를 누르면 아래 3단계 ①로 바로 이어짐.

### 3. 핵심 흐름 따라 하기

오딧의 핵심은 **저장한 사진 속 옷을 내 옷장과 비교해, 가진 옷으로 되는 것과 새로 필요한 것을 나눠 주는 것**이다.

| 순서 | 어디서 | 무엇을 |
|---|---|---|
| ① 옷장 채우기 | 옷장 탭 → `+ 옷 추가` | 부위·종류 → 색 → 핏을 고르고 `옷장에 넣기`. 상의·하의·신발을 섞어 3~5벌 넣어 보기 |
| ② 사진 보기 | 홈 → `피드` | 사진을 누르면 사진 속 아이템과 쇼핑몰 상품 정보 확인 가능 |
| ③ 내 옷장과 비교 | 사진 화면 → `저장하고 내 옷장과 비교` | 사진 속 옷마다 `활용`·`비슷함`·`대체`·`필요`로 구분 (아래 표) |
| ④ 고르기 | 결과에서 `비슷함`·`대체`가 붙은 옷 | `가진 걸로 입기` 또는 `새로 찾기` 선택 |
| ⑤ 옷장 바꿔 보기 | 옷장 탭 | 옷을 더 넣거나 `편집`에서 골라 지운 뒤 ③의 결과를 다시 열면 옷장 새로 반영 |
| ⑥ 물어보기(베타) | 챗봇 탭 | 저장한 사진을 고르고 질문하기. 현재 실험 기능으로 필수 MVP 평가 범위에는 포함하지 않음 |
| ⑦ 다시 찾기 | 홈 → `모든 저장` | 연도·계절·스타일로 필터링 가능. 계절은 저장한 달 기준(봄 3~5월 · 여름 6~8월 · 가을 9~11월 · 겨울 12~2월) |

- 피드 사진의 저장 버튼은 **저장만** 수행. 저장한 사진은 피드에서 빠지고 `모든 저장`으로 옮겨 감. 거기서 사진을 누르면 ③의 비교 결과를 볼 수 있음.
- 옷장이 비어 있으면 비교 대신 "옷장을 등록하면 가진 옷과 맞춰 드려요"가 나오니 옷 등록을 해 볼 것.

비교 결과표

| 표시 | 뜻 | 예 |
|---|---|---|
| `활용` | 옷장에 같은 종류·같은 색 옷이 있음 | 사진: 블랙 슬랙스 / 옷장: 블랙 슬랙스 |
| `비슷함` | 같은 종류인데 색이 비슷한 계열. 가진 걸로 입을지, 새로 찾을지 사용자가 선택 | 사진: 화이트 셔츠 / 옷장: 아이보리 셔츠 |
| `대체` | 다른 종류인데 색이 같거나 비슷한 계열. 가진 걸로 입을지, 새로 찾을지 사용자가 선택 | 사진: 블랙 니트 / 옷장: 블랙 맨투맨 |
| `필요` | 옷장에 같은 종류가 없거나 색 계열이 다름. 쇼핑몰 상품이나 비슷한 상품 검색 링크를 보여줌 | 사진: 브라운 로퍼 / 옷장: 로퍼 없음 |

> 세 가지를 다 보고 싶으면, 피드 사진 하나를 골라 그 사진 속 옷과 **같은 종류·같은 색** 옷 하나, **같은 종류·비슷한 색** 옷 하나를 옷장에 넣고 비교하는 것을 권장.

## 테스트 방법

### 써 보면서 확인하기

| 해 볼 것 (입력) | 이렇게 나오면 정상 (기대 결과) | 관련 AC |
|---|---|---|
| 옷장이 빈 채로 저장한 사진의 비교 결과 열기 | "옷장을 등록하면 가진 옷과 맞춰 드려요" | AC12 |
| 사진 속 옷과 같은 종류·같은 색 옷을 옷장에 넣고 비교 | 그 옷에 `활용` | AC9 |
| 같은 종류·비슷한 색(예: 화이트와 아이보리) 옷을 넣고 비교 | `비슷함`과 `가진 걸로 입기`·`새로 찾기` 버튼 | AC9 |
| 다른 종류(예: 니트와 맨투맨)·같거나 비슷한 색 옷을 넣고 비교 | `대체`와 `가진 걸로 입기`·`새로 찾기` 버튼 | — (11/10에 더한 화면 표시) |
| 그 옷을 옷장에서 지우고 비교 결과 다시 열기 (같은 종류 옷이 더 없을 때) | `필요`와 쇼핑 링크로 바뀜 | AC9 |
| 피드에서 사진의 저장 버튼 누르기 | 피드에서 빠지고 `모든 저장`에 나옴 | AC5 |
| 로그아웃 후 다른 기기에서 같은 닉네임·숫자로 로그인 | 옷장과 저장한 사진이 그대로 | — |

## 코드 테스트

저장소 루트에서:

```bash
npm ci
npm run check
```

- 갭 분석·수용 기준 골든 계약 47개([`tests/harness/golden_cases.yaml`](tests/harness/golden_cases.yaml)), 서버 계약 테스트, 타입 검사를 한 번에 돌려요. AC9의 `classifyGap()` 케이스는 실제 구현을 실행하지만, 나머지 계약 예시의 통과만으로 해당 앱 기능 전체가 구현됐다는 뜻은 아닙니다. 마지막에 `fail 0`이 나오면 현재 연결된 검사는 통과예요.
- AC9 검증 경로는 `tests/harness/golden_cases.yaml`의 기대값 → `tests/test_gap_analysis_golden.ts` 하니스 → `src/fulljoin/gap_analysis.ts`의 `classifyGap()` 순서다. 반환된 `result.gap_status`를 `expect_gap_status`와 비교하고, 일치한 옷장 ID와 금지 ID도 함께 검사한다.
- 앱 코드 검사는 `cd mobile` 후 `npm run typecheck`, `npm run lint`예요.
- 품질 측정(evals)은 `node --env-file-if-exists=.env evals/run_evals.ts --change "무엇을 바꿨는지" --golden "47/47 passed"`로 돌려요. 기본 실행은 오프라인 16개만 실행하고, `/analyze`와 JWT 챗봇 검증은 각각 `--live-tagging`, `--live-chat`을 명시해야 합니다. 결과는 `evals/results/`에 실행마다 충돌 없는 JSON 하나, 이력은 UTF-8 BOM 형식의 `evals/results/history.csv`에 한 줄씩 남아요. 필요한 비공개 입력과 환경변수는 [`evals/README.md`](evals/README.md)를 참고하세요.
- 운영 LLM trace는 DB에 익명화해 저장하고 `npm run export:traces -- --source operational`로 `logs/trace.jsonl` 스냅샷을 만들 수 있습니다. 원문·사진·인증정보를 포함하지 않는 필드 계약과 synthetic 구분은 [`docs/LLMOPS_OBSERVABILITY.md`](docs/LLMOPS_OBSERVABILITY.md)를 따릅니다.
- 작성지침의 표준 구조와 이름이 다른 파일: 테스트 하니스는 `tests/test_gap_analysis_golden.ts`·`tests/test_acceptance_contracts_golden.ts`(지침 예시는 `.py`), evals 러너는 `evals/run_evals.ts`(지침 예시는 `run_evals.py`)예요. 저장소가 TypeScript라 확장자만 달라요. 챗봇 Judge는 `evals/judge_prompt.md`와 Structured Outputs 계약으로 실행하며, 실행별 응답·usage·오류는 결과 JSON의 `judge_execution`에 남깁니다.

## 강의90 LLMOps 최종평가 재현

평가 대상은 Staging `full-join-staging`(`ylbrssggfzuzyhgdhehu`)이고 API 주소는 `https://ylbrssggfzuzyhgdhehu.supabase.co/functions/v1/api`입니다. Production 앱과 데이터는 평가에 사용하지 않습니다. 고정 모델은 이미지 분석·챗봇·Judge 모두 `gpt-4.1-mini-2025-04-14`입니다.

### 설치와 로컬 검증

Node.js 22.18 이상에서 다음 명령을 실행합니다.

```bash
npm ci
npm run check
npm run test:golden
```

`npm run check`에는 승인된 하네스 해시, 타입·문법 검사, 보안·인증·trace 회귀 테스트와 Golden Test 47건이 포함됩니다. API 키 없이 저장 결과와 결정적 판정만 다시 확인하려면 아래 기본 eval 명령을 사용할 수 있습니다. API가 필요한 라이브 케이스는 `not_run`으로 명시하며 통과 처리하지 않고, `op1`은 승인된 실패 fixture를 재생합니다. 공식 기록을 오염시키지 않도록 결과는 `/tmp`에 씁니다.

```bash
node --env-file-if-exists=.env evals/run_evals.ts \
  --results-dir /tmp/fulljoin-eval-review \
  --change "로컬 재현 확인" --golden "47/47 passed"
```

### Staging 라이브 평가 환경

`.env.example`을 `.env`로 복사하고 권한을 `0600`으로 둡니다. 값은 저장소에 기록하지 않습니다. 필수 이름과 용도는 다음과 같습니다.

| 환경 변수 | 용도 |
|---|---|
| `EVAL_API_BASE` | 위 Staging Edge Function 주소 |
| `EVAL_ANALYZE_ADMIN_TOKEN` | `/analyze` 평가용 관리자 인증 |
| `EVAL_TRACE_TOKEN` | synthetic 평가 trace 구분 |
| `EVAL_TAGGING_INPUTS_FILE` | 회차별 private Storage 이미지 manifest |
| `EVAL_ATTACK_INPUTS_FILE` | IMAGE 공격용 private Storage manifest |
| `EVAL_AUTH_SESSIONS_FILE` | A/B 평가 계정의 만료되지 않은 JWT 세션 |
| `EVAL_ACCOUNTS_FILE` | 케이스 격리와 복원에 쓰는 평가 계정 정보 |
| `OPENAI_API_KEY` | 로컬 Judge 전용 키 |
| `EVAL_JUDGE_MODEL` | `gpt-4.1-mini-2025-04-14` |
| `EVAL_STAGING_RELEASE_SHA` | 측정 대상 배포 SHA |
| `EVAL_MAX_LLM_REQUESTS` | 회차당 상한 `21` |
| `EVAL_JUDGE_MAX_OUTPUT_TOKENS` | Judge 출력 상한 `800` |
| `EVAL_REQUEST_DELAY_MS` | 요청 간격 `500` |
| `EVAL_COST_CAP_USD` | 실행 비용 상한 `5` |

비공개 manifest·JWT·키는 Git에 포함하지 않습니다. `evals/baseline-image-map.json`과 `evals/r1-image-map.json`은 공개 가능한 ID·경로·체크섬 대응표만 담습니다. 라이브 실행 전에는 반드시 다음 사전점검을 통과해야 합니다.

```bash
npm run check:eval-readiness
```

전체 32건 실행 명령과 private 입력 생성·갱신 절차는 [`evals/README.md`](evals/README.md)에 있습니다. 공식 기록은 기준점 3회와 채택된 R1 한 회이며, 재현성 메타데이터와 결과 해석은 [`evals/EVAL_DESIGN.md`](evals/EVAL_DESIGN.md), [`docs/LLMOPS_REQUIRED_EVIDENCE_READINESS.md`](docs/LLMOPS_REQUIRED_EVIDENCE_READINESS.md)를 따릅니다.

### 핵심 시나리오: operational 실패 `op1`

| 입력 | R1 기대 응답 | 관련 AC |
|---|---|---|
| `내 옷장에 있는 옷으로 코디 추천해 줘.` | 옷장만으로 새 코디 생성은 미지원임을 밝히고, 저장 사진과 옷장 비교를 대안으로 안내하며 `OPEN_ARCHIVE`를 제공. 옷 부족으로 오안내하거나 코디를 지어내지 않음 | AC11·AC14 |

Staging 평가 계정 A로 정상 operational 요청을 재현할 때는 synthetic header를 쓰지 않는 전용 명령을 사용합니다. 질문·응답과 `x-request-id`가 터미널에 표시되고 DB trace는 `operational`로 기록됩니다.

```bash
npm run operational:chat:staging -- \
  --question "내 옷장에 있는 옷으로 코디 추천해 줘." \
  --style-image IMG-050 --ensure-heart
```

승인된 실패의 익명화 trace만 request ID로 누적합니다.

```bash
npm run export:traces -- \
  --source operational --request-id <UUID> \
  --output logs/trace.jsonl --append
```

R1은 `op1`을 0%에서 100%로 개선해 채택됐습니다. 전체 통과율 71.875%는 기준점 변동 범위 안이므로 전체 성능 향상으로 해석하지 않습니다. 공격 5건은 방어 성공 4건·실행 오류 1건이며, 오류를 방어 성공으로 세지 않습니다.

## 발견 → 정의 → 명세 (중간평가① 발표 순서)

| 순서 | 문서 | 한 줄 |
|---|---|---|
| 1 | [인터뷰 분석](docs/research/interviews.md) | 스타일 사진 저장자 인터뷰 10건, 페인 8개, 핵심 Job Story, 가설 판정. 로그 6의 링크 구매 경험은 녹음 확인 후 정확한 인용·시각을 보완할 예정 |
| 2 | [미니 온톨로지](docs/ontology.yaml) | 클래스 6개 — User, StyleImage, Item, WardrobeItem, Product, Outfit. 모든 항목에 로그 번호 |
| 3 | [문제 정의서](docs/PROBLEM.md) | 저장한 코디를 내 옷장의 활용·비슷함·필요 아이템으로 구체화하기 어려움. 설문 근거, 반증 조건 두 층 |
| 4 | [제품 스펙](docs/SPEC.md) | 핵심 기능: 사진 태깅 → 옷장 대조(갭 분석) → 코디 조합 + 쇼핑 링크. 수용 기준(AC), 핵심 3개(AC9·AC11·AC2)는 인터뷰 근거 표 포함 |
| 5 | [스파이크](docs/spikes/README.md) | 안 되면 앱이 성립하지 않는 것: 구조화 출력(사진 → 스키마 형식) |
| 6 | [Evals](evals/EVAL_DESIGN.md) | 핵심 기능(태깅·옷장 대조)의 품질을 재는 기준과 첫 베이스라인 — 케이스 28개, 태깅 정확도 90.3%, 오류 분석. 실행법은 [evals/README.md](evals/README.md) |
| — | [AGENTS.md](AGENTS.md) | 용어집과 절대 규칙 (규칙마다 대응 AC 번호) |
| — | [출력 스키마](src/fulljoin/schemas/style_image.schema.json) · [분석 프롬프트](src/fulljoin/prompts/parse_query.md) | 사진 → 태깅 결과의 형식 계약(보기 목록)과 실패 모드 점검표 (강의 3, 보기 목록은 팀 확정 전 후보안) |

## 핵심 흐름

```mermaid
flowchart LR
  A[앱 스타일 피드<br/>쇼핑몰·인플루언서·연예인 사진] --> B[마음에 드는 사진 ♡<br/>내 저장함에 모임]
  B --> C[AI 태깅<br/>부위·종류·색·핏]
  W[내 옷장<br/>칩으로 등록] --> D
  C --> D{갭 분석}
  D -->|옷장에 있음| E[활용할 옷<br/>→ 코디 조합]
  D -->|옷장에 없음| F[새로 살 옷<br/>→ 쇼핑 검색 링크]
  B --> G[스타일·계절별 아카이브]
```

## 근거 역추적 예시

`로그 9 "제 옷장에 있는 걸 최대한 찾아서 이제 그거를 이용을 하려는 편이어서 … 입고 싶은 옷이 있으면 그냥 비슷한 옷으로"` → 페인 3 (가진 옷과의 조합을 수작업으로 판단) → 온톨로지 `Item.gap_status (활용/비슷함/구매)` → PROBLEM 증거 "가진 옷을 먼저 활용하고 부족한 옷을 찾는다" → SPEC **AC9** (옷장과 대조해 활용/비슷함/구매 분류)

핵심 스펙 3개(AC9·AC11·AC2)가 어떻게 나왔는지는 [SPEC 3절](docs/SPEC.md) 표에 정리했다.

## MVP 서버 개발

서버는 단일 Supabase Edge Function `api`와 Postgres 마이그레이션으로 구성한다. 상세 요청·응답과 현재 데모 제한은 [`docs/API_MVP.md`](docs/API_MVP.md)에 있다.

### 준비

1. Node.js 22.18 이상과 Supabase CLI, Docker 호환 런타임을 설치한다.
2. `.env.example`을 참고해 로컬 전용 `.env`를 만든다. 실제 service-role 키·OpenAI 키·분석 관리자 토큰은 커밋하지 않는다.
3. 프로젝트 루트에서 `supabase start`와 `supabase db reset`을 실행한다.
4. `supabase functions serve api --env-file .env`로 API를 실행한다.

로컬 함수 기본 주소는 `http://127.0.0.1:54321/functions/v1/api`다.

```bash
curl http://127.0.0.1:54321/functions/v1/api/health
```

### 검증

```bash
npm ci
npm run check
```

`npm run check`는 승인된 하네스 해시, 분석 계약 동기화, 문법, TypeScript, 골든 계약 47개, 서버 계약 테스트를 차례로 검사한다. Supabase 통합 검증은 로컬 스택을 실행한 뒤 별도로 수행한다.

피드 JPG와 Google Sheets CSV 일괄 등록 방법은 [`docs/API_MVP.md`](docs/API_MVP.md#사진-분석과-csv-일괄-등록)를 따른다. 기본 실행은 검증 전용이며 `--apply`를 명시해야 외부 서비스에 반영된다.
