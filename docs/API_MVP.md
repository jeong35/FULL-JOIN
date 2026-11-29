# MVP 서버 API 계약

> 사용자 API의 현재 인증 계약은 `PRIVATE_BETA_POLICY.md`를 따른다. `POST /beta-auth/login` 외 사용자 route는 Bearer JWT가 필요하고 요청 `user_id`는 JWT `sub`와 같아야 한다.

## Private Beta 로그인

`POST /beta-auth/login`은 `{nickname, pin}`을 검증한다. 기존 닉네임은 기존 bcrypt PIN 검증과 5회 실패·15분 잠금을 그대로 적용한다. 미등록 닉네임은 서버의 `BETA_SIGNUP_ENABLED=true`일 때만 Auth 사용자와 `beta_accounts` 행을 원자적으로 연결해 자동 가입하며, 기본값 `false`에서는 기존 계정 로그인만 허용한다. 성공하면 `{user, session, returning, account_created, styles}`를 반환한다. `account_created`는 이번 요청에서 신규 계정이 만들어졌는지를 뜻한다. PIN은 Auth 비밀번호가 아니며 응답·로그·이벤트에 남기지 않는다. 잘못된 PIN·잠금·가입 비활성화는 모두 `401 invalid_credentials`, 서버 rate limit은 `429 rate_limited`다. 이후 사용자 API는 Bearer access token을 보내며 refresh token은 Supabase Auth 공개 endpoint에서 회전한다.

공개 로그인 경계는 서버-peppered network/nickname digest로 영속 rate limit을 적용한다. 시연 기본값은 network당 15분 300회, nickname당 15분 10회이며, 자동 가입은 network당 1시간 100회와 전체 200계정으로 추가 제한한다. 제한값과 window는 `BETA_AUTH_*`, `BETA_SIGNUP_*` 서버 환경변수로 조정할 수 있다. 네트워크 키는 Supabase Cloudflare 경계의 유효한 `cf-connecting-ip`만 사용하고 클라이언트가 넣을 수 있는 `x-forwarded-for`는 신뢰하지 않는다. 원시 IP·닉네임·PIN은 rate-limit 테이블이나 로그에 저장하지 않는다. 동시 가입은 DB transaction lock과 `beta_accounts.nickname_normalized` unique 제약을 정본으로 삼으며, 경쟁에서 진 Auth 사용자를 삭제한 뒤 승자 계정의 원래 PIN만 검증한다.

이 문서는 `docs/SPEC.md` 5절을 구현할 때 필요한 호출 예시와 현재 데모 제한을 기록한다. 제품 판정의 정본은 `docs/SPEC.md`다.

## 공통

- Supabase Edge Function 이름: `api`
- 배포 기본 URL: `https://<project-ref>.supabase.co/functions/v1/api`
- 오류: `{ "error": { "code": string, "message": string, "field"?: string } }`
- 사용자 경로는 `Authorization: Bearer <Supabase access token>`을 요구한다. 서버가 `auth.getUser`로 확인한 JWT subject가 사용자 ID의 정본이다.
- 전환 기간에는 기존 `user_id` 필드를 유지하지만 JWT subject와 다르면 `403 user_id_mismatch`, 토큰이 없거나 유효하지 않으면 `401 authentication_required`다. 이 변경은 아직 운영 배포되지 않았다.
- `/health`와 별도 `x-admin-token`을 쓰는 운영자 경로는 기존 계약을 유지한다. 공개·관리 경로와 사용자 경로가 같은 함수에 있어 gateway는 아직 `verify_jwt=false`이고, 사용자 경로가 함수 내부에서 JWT를 검증한다.

## 구현된 경로

| 메서드 | 경로 | 설명 |
|---|---|---|
| `GET` | `/health` | 함수 실행 상태와 선택적 release metadata 확인 |
| `POST` | `/wardrobe` | 옷장 아이템 등록 |
| `GET` | `/wardrobe?user_id=` | 사용자의 옷장 조회 |
| `GET` | `/style-preferences?user_id=` | 사용자의 추구미 조회 |
| `PUT` | `/style-preferences` | 사용자의 추구미를 0~3개로 교체 저장 |
| `GET` | `/feed?user_id=` | AC15 홈 피드 순서와 검색·필터용 아이템 요약 |
| `GET` | `/feed?style=` | 선택 스타일 최신순 필터 |
| `GET` | `/archive?user_id=&style=&season=` | 저장한 사진을 스타일·계절로 필터링하고 최근 저장순으로 조회 |
| `POST` | `/chat` | 베타 기능. 저장된 사진 분석과 실제 옷장을 재사용해 질문에 답변(MVP 필수 평가 제외) |
| `GET` | `/chat/history?style_image_id=&limit=&before=` | 인증 사용자의 사진별 대화 기록을 ordinal cursor로 조회 |
| `DELETE` | `/chat/history?style_image_id=` | 인증 사용자의 해당 사진 conversation과 메시지를 삭제 |
| `POST` | `/events` | 앱 사용 기록(이탈 지점·최종 목표 측정용) 저장, 이름은 `docs/EVENTS.md` 목록만 |
| `GET` | `/weather?lat=&lon=&days=` | 추천 탭 날씨. 기상청 단기·중기예보를 하루 단위로 바꿔 오늘부터 최대 10일 |
| `POST` | `/analyze` | Storage의 피드 사진을 운영자가 1회 AI 태깅하고 비공개 저장 |
| `PUT` | `/style-images/{id}/items/{item_id}/product` | 선택한 아이템에 정확한 상품 링크와 페이지 메타데이터 연결 |
| `GET/PUT` | `/style-images/{id}/review` | AI 원본은 보존하고 운영용 스타일·아이템을 조회·검수 |
| `PUT` | `/style-images/{id}/publish` | 검수된 사진만 피드에 공개하거나 공개 취소 |
| `POST` | `/style-images/{id}/heart` | 하트 저장과 갭 분석 |
| `DELETE` | `/style-images/{id}/heart` | 하트 취소 |
| `POST` | `/style-images/{id}/items/{item_id}/decision` | `비슷함` 아이템의 활용·구매 선택에 따른 코디·상품 응답 |

## 홈 피드 검색·필터

`GET /feed?user_id=`의 기존 순서와 필드는 유지한다. 각 `style_images[]`에 검색·필터용 `items: [{ slot, kind, color }]` 요약을 추가하며 `item_id` 오름차순으로 고정한다. 모바일은 전체 피드를 받은 뒤 스타일·종류·색과 검색어를 로컬에서 적용하므로 필터 결과에서도 AC15의 취향→이웃→기타 순서를 바꾸지 않는다. 브랜드·상품명·사진 원문은 검색 색인이나 행동 이벤트에 넣지 않는다.

## 옷장 등록 예시

```json
{
  "user_id": "demo-user",
  "slot": "하의",
  "kind": "슬랙스",
  "color": "블랙",
  "visual_fit": "와이드"
}
```

`visual_fit`은 종류별 표를 따른다. 핏이 있는 종류도 앱에서 `모르겠어요`를 고르면 `null`을 보낼 수 있다. 숏팬츠는 `슬림`, `일자`, `와이드`, `버뮤다` 또는 `null`을 받는다. 로퍼의 `슬림`, 목록에 없는 색 `검정`처럼 종류·enum에 맞지 않는 값은 `400 invalid_enum`이다.

## 하트와 빈 옷장

하트 요청은 `{ "user_id": "demo-user" }`를 받는다. 각 `items[]`에는 갭 판정뿐 아니라 결과 화면에 필요한 `slot`, `kind`, `color`, `visual_fit`, `visibility`, 근거가 있는 상품 식별 정보가 함께 온다. 옷장이 있으면 선택적 `match_metadata`가 `{ "wardrobe_item_id", "reason_code", "reason" }` 형태로 추가된다. 이 ID는 반드시 같은 응답의 `wardrobe_item_ids` 첫 후보이거나, 후보가 없는 `구매`에서는 `null`이다. `reason`은 실제 종류·색·핏의 일치·차이만 간결하게 설명하며 유사도 숫자는 공개하지 않는다. 동적인 한국어 조사가 필요한 값은 공통 종성 판별을 사용하고, 발음을 확정할 수 없는 값은 조사 없는 문장으로 표현한다. 기존 필드는 바뀌지 않으므로 구버전 클라이언트는 새 필드를 무시할 수 있다. 옷장이 비어 있으면 갭 분석을 실행하지 않고 각 `gap_status`를 `null`로 반환하며 `옷장을 등록하면 가진 옷과 맞춰 드려요`를 함께 준다. 대표상품이 있으면 응답 최상위의 `shop`, `product_name`, `product_url`로 정확한 상품 페이지를 제공한다. 하트 취소는 `hearts` 행을 삭제하므로 아카이브 대상에서도 빠진다.

## 비슷한 아이템 선택

하트 응답에서 `gap_status`가 `비슷함`인 아이템만 활용 또는 구매를 선택할 수 있다. 선택은 저장하지 않으므로 사진을 다시 열면 다시 두 선택지가 보인다.

```json
{
  "user_id": "demo-user",
  "decision": "활용"
}
```

`활용`은 현재 옷장에 실제 등록된 매칭 아이템별 코디를 반환한다. `구매`는 해당 사진 아이템에 검증된 상품 링크가 있으면 그 정확한 상품만 반환하고, 링크가 없으면 근거 없는 상품을 만들지 않고 빈 목록을 반환한다. 하트하지 않은 사진은 `409 heart_required`, 현재 옷장 기준으로 더 이상 `비슷함`이 아닌 아이템은 `409 decision_not_available`이다.

## 저장 아카이브

`GET /archive?user_id=demo-user`는 현재 하트가 남아 있는 공개 사진만 최근 저장순으로 반환한다. `style=미니멀`과 `season=가을`은 함께 또는 따로 사용할 수 있다. 계절은 저장 시각의 월을 기준으로 봄 3~5월, 여름 6~8월, 가을 9~11월, 겨울 12~2월로 자동 계산한다.

## 저장 사진 챗봇

`POST /chat`은 현재 **베타 API이며 필수 MVP 완료 판정에서 제외**한다. `{ "user_id": "demo-user", "style_image_id": "IMG-001", "message": "이 옷이랑 뭐 입어?" }`를 받는다. 사진을 다시 분석하지 않고 저장된 아이템 분류와 현재 옷장만 사용한다. 응답에는 기존 필드 외에 `conversation_id`, `intents`, `answer_sections`, 선택적 진단용 `comparison[]`이 추가된다. `comparison[]`의 gap/후보/근거는 비교 화면과 같은 `classifyGap`·승인된 대체 종류표를 사용한다. `claimed_owned_item_ids`에는 조회한 현재 옷장에 실제 존재하고 비교 또는 승인된 대체 후보인 ID만 들어간다. 같은 인증 사용자와 `style_image_id`는 하나의 conversation을 재사용하며 사용자·assistant 메시지를 한 exchange로 저장한다.

`GET /chat/history`는 `style_image_id`가 필수이고 `limit`은 기본 50·최대 100이다. 응답 메시지는 시간순이며 `next_before`가 있으면 같은 값을 다음 요청의 `before`로 전달한다. 다른 사용자의 conversation은 존재 여부를 드러내지 않고 빈 결과로 반환한다. `DELETE /chat/history`는 JWT subject 소유자의 해당 conversation만 삭제하고 메시지는 cascade 삭제한다. 하트를 취소해도 동일하게 conversation이 삭제된다. 원문 메시지는 `llm_operation_metrics`에 복제하지 않는다. 자동 보존 기간과 계정 전체 삭제는 제품 정책 확정 전 운영 적용하지 않는다.

서버가 `wardrobe_outfit`, `saved_photo_outfit`, `product_search`, `general_advice`, `mixed`, `out_of_scope`를 자동 분류한다. 사용자가 상담 유형을 먼저 선택하지 않는다. 보유 옷·상품 탐색·저장 사진·범위 밖 질문은 결정론적 grounded 응답(`answer_source: grounded`)을 사용하며, 빈 옷장에서도 상품 탐색은 가능하다. 일반 패션 조언이 포함된 질문만 LLM을 호출한다. 복합 답변은 `answer_sections`의 `내 옷장 기준`, `저장 사진 기준`, `일반 패션 조언`을 분리한다. 모델은 보유 여부를 주장하지 않으며 실제 상품명·브랜드·가격·사이즈·URL을 만들지 않는다. 실패 시 `answer_source: fallback`으로 구조화된 비교 결과를 유지한다. 쇼핑 질문은 아이템 분류로 만든 `match_type: similar` 검색 링크만 반환한다. 하트하지 않은 사진은 `409 heart_required`다. 상세 JSON은 `docs/FRONTEND_MATCH_CHAT_HANDOFF.md`를 따른다.

## Release metadata

`GET /health`는 기존 `{ "ok": true }`와 함께 `release.git_sha`, `release.released_at`을 반환한다. 배포 환경에 `RELEASE_GIT_SHA`, `RELEASED_AT`이 설정되지 않았으면 두 값은 `null`이다. 값 설정과 검증 절차는 `docs/OPERATIONS_RELEASE.md`를 따른다.

## 사용 기록

`POST /events`는 `{ "device_id", "session_id", "platform", "events": [{ "name", "ts", "user_id", "props" }] }`를 한 번에 1~20개 받아 `user_events` 표에 넣고 `{ "accepted": N }`을 돌려준다. 이름은 `src/fulljoin/events.ts`의 닫힌 목록만 받고, 속성은 12개까지 짧은 글자·숫자·참거짓만 받는다. 닉네임·숫자 4자리·채팅 내용은 받지 않는다. 앱은 사전 확인(preflight) 없이 보내려고 `content-type: text/plain`으로 보낸다. 이벤트 목록과 조회 쿼리는 `docs/EVENTS.md`.

## 추천 탭 날씨

`GET /weather?lat=37.2596&lon=127.0465&days=7`은 로그인 사용자의 Bearer access token이 필요한 API다. 한국 안 좌표만 받으며(위도 32.5~39, 경도 124~132, 1~10일, 기본 7일), 모바일은 공통 API request의 token refresh·1회 재시도 경로를 사용한다. 서버가 공공데이터포털의 기상청 단기예보(`VilageFcstInfoService_2.0/getVilageFcst`, 오늘~4일 뒤)와 중기예보(`MidFcstInfoService/getMidLandFcst`·`MidFcstInfoService/getMidTa`, 4~10일 뒤)를 서비스 키 `KMA_SERVICE_KEY`(Supabase Secrets)로 받아 `{ "days": [{ "date", "min", "max", "sky", "pop", "feels_like"?, "hourly": [{ "time", "temp", "sky", "pop" }] }], "issued_at", "source": "기상청" }`으로 돌려준다. `sky`는 `맑음`·`구름 많음`·`흐림`·`비`·`비/눈`·`눈`·`소나기` 중 하나, `hourly`는 단기예보 범위의 08~20시 2시간 간격이다. 위경도는 기상청 격자(nx, ny)로, 중기예보는 가장 가까운 대표 도시의 기온 구역과 그 도의 육상 구역으로 바꾼다. 중기예보를 받지 못하면 단기예보 날짜만 준다. 인증이 없으면 `401 authentication_required`, 키가 없으면 `503 weather_not_configured`, 기상청이 답하지 않으면 `502 weather_unavailable`. 계산과 모바일 인증 경로 검증은 `scripts/check-weather.mjs`에서 수행한다.

## 사진 분석과 CSV 일괄 등록

`POST /analyze`는 `x-admin-token` 헤더와 아래 JSON을 받는다. `image_path`는 비공개 `feed-images` 버킷 안의 경로이며 파일명(확장자 제외)은 `image_id`와 같아야 한다.

```json
{
  "image_id": "IMG-001",
  "image_path": "feed/IMG-001.jpg",
  "source": "쇼핑몰",
  "source_url": "https://example.com/product/1",
  "permission": "미요청",
  "approved_style": ["미니멀"]
}
```

`approved_style`이 없으면 모델의 추천을 임시로 저장하고 응답의 `style_review_required`가 `true`가 된다. 모든 신규 사진은 `published=false`로 저장되므로 팀 검토 전 피드에 나오지 않는다. 옷이 없는 사진은 `422 no_clothing_items`로 거절하며 DB에 저장하지 않는다. 같은 `image_id`를 다시 요청하면 OpenAI를 다시 호출하지 않고 기존 결과를 반환한다(AC4). 여러 업로더가 동시에 같은 사진을 요청해도 DB의 사진별 claim을 먼저 획득한 하나만 OpenAI를 호출하며, 나머지는 완료를 기다렸다가 저장된 결과를 재사용한다.

공유 Google Sheets URL을 직접 넘기거나 CSV로 내려받아 먼저 검증한다. 시트에는 `image_id,file_name,page_url,permission,notes,source` 열이 필요하고 `style`은 선택이다. `notes`는 팀 메모라 모델이나 DB로 보내지 않는다.

```bash
npm run import:style-images -- --sheet-url 'https://docs.google.com/spreadsheets/d/문서_ID/edit?gid=0'
# 또는
npm run import:style-images -- --csv /절대/경로/images.csv --photos /절대/경로/jpg
```

검증 후 실제 Storage 업로드와 분석을 실행한다. 이미 Storage에 올린 경우 `--photos`를 생략해도 되며 기본 경로는 `feed/<file_name>`이다.

피드 원본, 출처표, 실제 `data/seed/style_images.jsonl`은 공개 저장소에 커밋하지 않는다. 사진은 Supabase Private Storage, 운영 기준 데이터는 Supabase DB에 두며 JSONL은 로컬 import 과정에서만 사용한다.

```bash
npm run import:style-images -- --sheet-url 'https://docs.google.com/spreadsheets/d/문서_ID/edit?gid=0' --apply
# 또는
npm run import:style-images -- --csv /절대/경로/images.csv --apply
```

처음에는 `--limit 3 --apply`로 세 장만 확인하는 것을 권장한다. 실행 보고서는 `.cache/style-image-import-*.json`에 남는다.

## 대표 상품 연결

사진 속 아이템을 확인한 후 대표 상품 아이템 하나를 명시해 연결한다. `product_url`을 생략하면 쇼핑몰 사진의 `source_url`을 사용한다. 서버는 JSON-LD와 Open Graph에서 `shop`, `brand`, `product_name`을 추출하며, 쇼핑몰이 접근을 막거나 정보가 없어도 정확한 `product_url` 저장은 계속 진행한다.

```bash
npm run link:item-product -- --image-id IMG-001 --item-id IMG-001-ITEM-01
```

코디 사진에 다른 상품 링크를 추가할 때는 주소를 명시하고 대표 상품이 아니라고 표시할 수 있다.

```bash
npm run link:item-product -- --image-id IMG-001 --item-id IMG-001-ITEM-02 \
  --product-url 'https://shop.example/product/2' --not-representative
```

링크를 이미지 전체에 자동 연결하지 않고 아이템을 명시하는 이유는, 코디 사진에 여러 아이템이 있어 잘못된 옷에 정확한 상품 정보를 붙이면 AC2를 위반하기 때문이다.

## 사진 검수와 공개

AI의 최초 결과는 `style_images.tagging`에 그대로 남는다. 검수 API는 서비스에서 사용하는 `style_images.style`과 `style_image_items`의 분류값만 고치고 `reviewed_at`을 기록하며, 수정 또는 재검수한 사진은 항상 `published=false`로 둔다.

현재 값을 먼저 확인한다.

```bash
npm run review:style-image -- --image-id IMG-001 --show
```

수정할 것이 없으면 현재 값을 승인한다.

```bash
npm run review:style-image -- --image-id IMG-001
```

수정이 필요하면 JSON 파일을 만든다. `style`과 `items` 중 바꿀 값만 넣을 수 있고, 아이템은 기존 `item_id`를 명시한다.

```json
{
  "style": ["캐주얼", "스트릿"],
  "items": [
    {
      "item_id": "IMG-001-ITEM-01",
      "slot": "아우터",
      "kind": "점퍼",
      "color": "브라운",
      "visual_fit": "오버사이즈",
      "visibility": "전체"
    }
  ]
}
```

```bash
npm run review:style-image -- --image-id IMG-001 --input /절대/경로/IMG-001-review.json
```

검수가 끝난 사진만 공개한다. 검수하지 않은 사진은 서버가 `409 review_required`로 거절한다.

```bash
npm run publish:style-image -- --image-id IMG-001
```

다시 숨기려면 다음 명령을 사용한다.

```bash
npm run publish:style-image -- --image-id IMG-001 --unpublish
```

## 아직 구현하지 않은 경로

현재 MVP 서버 계약의 경로는 모두 구현됐다.

정확한 쇼핑몰 링크는 사진 전체가 아니라 분석된 `item_id`에 연결한다. MVP에서는 사진마다 대표 상품을 0~1개 두며, 링크가 없으면 모든 아이템의 `is_representative_product`가 `false`다. DB는 같은 사진에 대표 상품이 둘 생기는 것을 거부한다. 이후에는 다른 아이템에도 `false`로 각자의 정확한 상품 링크를 추가할 수 있다. `shop`·`brand`·`product_name`은 링크에서 추출을 시도하는 선택 정보이며, 추출 실패가 링크 저장을 막지 않는다.

### Action 챗봇 응답 확장

`POST /chat`의 `style_image_id`는 선택값이다. 사진이 있으면 기존 저장 사진 비교와 소유권 검증을 유지하고, 없으면 피드 검색·오늘의 룩 연결·저장 목록·일반 질문을 처리한다. 기존 `answer`, `products`, `comparison`, 사진 상담의 `intents`는 유지하며 `message`, `request_id`, `action_intents`, `results[]`, `actions[]`, `history_persisted`를 추가한다. 사진 없는 신규 요청에서는 `intents`도 Action intent와 동일하다. production에 CHAT-02 migration이 없으면 응답은 정상 반환하되 `conversation_id=null`, `history_persisted=false`다.
