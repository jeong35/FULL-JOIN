# 사용 기록(이벤트)과 측정 쿼리

사용자 이벤트는 단순 사용량 집계가 아니라 **문제 발견 → UX/기능 변경 → 같은 지표 재측정 → 개선 효과 검증**에 쓴다.

예: 첫 옷 등록 뒤 홈으로 이동하지 않고 오래 머물거나 종료하는 사용자가 많다면 `screen_view/screen_leave`와 `hint_*`를 함께 보고 병목을 확인한다. 다음 행동 말풍선을 개선한 뒤 동일 퍼널의 이탈률과 소요시간을 다시 측정한다.

- 저장 위치: Supabase `public.user_events`
- 전송: `POST /events`
- 개인 정보: 닉네임, 숫자 4자리, 채팅 원문은 보내지 않는다.
- 식별자: `user_id`(로그인 후 해시), `device_id`, `session_id`
- 세션: 마지막 분석 이벤트 이후 **30분 inactivity** 전까지 같은 `session_id`를 유지한다. 새로고침·탭 닫기·Safari 재접속도 30분 안이면 같은 세션이다.
- 시간: 클라이언트 `client_ts`와 서버 수신 `received_at`
- 모든 이벤트 `props`에는 `app_version`, `analytics_version`이 자동으로 붙는다.
- 현재 기본 `analytics_version`: `2026-11-29-beta-v2`
- 서버 계약은 이벤트당 property를 최대 12개로 제한한다. 클라이언트는 자동 메타데이터 3개(`client_event_id`, `app_version`, `analytics_version`)를 위해 사용자 정의 property를 최대 9개로 제한하며, 초과 이벤트를 조용히 잘라 보내지 않는다.
- 이벤트 전송 실패가 앱 사용을 막아서는 안 된다.

### 전송 내구성과 중복 처리

- 각 이벤트에는 클라이언트가 만든 `props.client_event_id`가 자동으로 붙는다. 이미지, 파일 경로, Base64, 닉네임, PIN은 넣지 않는다.
- 웹에서는 전송 전 이벤트를 `localStorage`의 제한된 outbox에 저장한다. 최대 200건, 최대 7일만 보존하고 오래된 항목부터 정리한다.
- 최대 20건씩 batch 전송하며 2xx 응답을 받은 항목만 제거한다. 네트워크·서버 실패는 2초부터 최대 60초까지 지수 backoff로 재시도하고, 온라인 복귀 때 다시 flush한다.
- 전송은 단일 실행으로 직렬화하며 앱의 주요 기능을 기다리게 하지 않는다. 서버 응답을 잃은 뒤 같은 batch가 재전송될 수 있으므로 분석 집계는 `client_event_id`를 우선 사용해 중복을 제거한다.
- 현재 네이티브 런타임은 저장 어댑터가 없어 메모리 outbox를 사용한다. 앱 강제 종료 뒤에도 보존하는 네이티브 저장은 TASK 3/4의 저장 계층과 함께 별도 검토한다.
- 서버 계약은 기존 `POST /events` batch 형식을 유지한다. 이번 변경은 DB migration이나 새 API route를 요구하지 않는다.

## 핵심 플로우

```text
최초 튜토리얼
→ 로그인
→ 추구미 설정
→ 옷장 등록
→ 피드 탐색
→ 사진 저장 또는 상세 진입
→ 저장하고 내 옷장과 비교
→ 비교 결과 확인
→ 가진 걸로 입기 / 새로 찾기 / 쇼핑 링크
→ 재방문
```

튜토리얼은 서비스 개념을 설명하고, 실제 화면의 다음 행동 말풍선은 맥락 안에서 행동을 연결한다. 둘의 효과는 각각 이벤트로 측정한다.

## 공통 원시 이벤트

| 이름 | 발생 시점 | 주요 속성 |
|---|---|---|
| `app_open` | 앱/웹 진입 | `path`, `logged_in` |
| `screen_view` | 논리 화면 진입 | `screen`, `previous_screen` (+ 화면별 선택 속성) |
| `screen_leave` | 다른 논리 화면 이동 | `screen`, `next_screen`, `duration_ms` |
| `app_background` | 탭 닫기·백그라운드 이동 | `screen`, `duration_ms` |
| `tab_click` | 하단 탭 클릭 | `from_tab`, `to_tab`, `reselect` |
| `back_click` | 공통 뒤로가기 클릭 | `screen` |
| `error_shown` | 사용자에게 오류가 표시됨 | `screen`, `error_code` |

### Tracking Plan 규칙

- 화면 진입/이탈은 화면마다 별도 `*_view` 이벤트를 만들지 않고 `screen_view/screen_leave`로 공통 기록한다.
- 현재 주요 `screen`: `intro`, `login`, `taste`, `ready`, `wardrobe`, `wardrobe_add_kind`, `wardrobe_add_color_fit`, `feed`, `archive`, `style_detail`, `result`, `chat`, `my`.
- `feed`와 `archive`는 같은 URL(/) 안의 탭이지만 사용자 관점의 논리 화면이 다르므로 서로 전환할 때도 `screen_leave → screen_view`를 남긴다.
- 사용자의 의도·제품 가치를 나타내는 행동(`photo_save_done`, `item_choice`, `result_view` 등)은 별도 이벤트로 유지하고, 행동의 맥락은 property로 구분한다.
- 새 이벤트는 분석 질문이 명확할 때만 추가하고, 클라이언트/서버 허용 목록과 이 문서를 함께 갱신한다.

### 세션 규칙

- 세션 경계는 브라우저 종료 여부가 아니라 **마지막 이벤트 이후 30분 inactivity**로 판단한다.
- 새로고침, Safari 탭 닫기, Safari 종료 후 재접속도 30분 안이면 기존 `session_id`를 재사용한다.
- `app_background`는 세션 종료 이벤트가 아니다. 백그라운드/탭 이탈 행동만 기록한다.
- 익명 상태에서 로그인 성공으로 `user_id`가 생기는 것은 같은 사용 흐름이므로 현재 세션을 유지한다.
- 로그인 사용자에서 로그아웃하거나 다른 사용자로 바뀌면 다음 이벤트부터 새 세션을 사용한다.
- 7일 테스트의 Activation/Core Value/재방문은 주로 `user_id` 기준으로 연결하고, `session_id`는 한 번의 연속 사용 흐름 분석에 사용한다.

## 온보딩·로그인·추구미

| 이름 | 발생 시점 | 주요 속성 |
|---|---|---|
| `intro_view` | 최초 튜토리얼 슬라이드 노출 | `step` |
| `intro_next` | 다음 | `step` |
| `intro_prev` | 이전 | `step` |
| `intro_skip` | 건너뛰기 가능한 경우 건너뜀 | `step` |
| `intro_done` | 마지막 시작하기 | |
| `login_nickname_start` | 닉네임 첫 입력 | |
| `login_pin_start` | PIN 첫 입력 | |
| `login_submit` | 시작하기 클릭 | `valid` |
| `login_validation_failed` | 입력 형식 오류 | `error_field`, `error_type` |
| `login_failed` | 계정 조회 실패 | `error_code`, `latency_ms` |
| `login_success` | 기존 로그인 또는 자동 가입 완료 | `returning`, `account_created`(신규 자동 가입 여부) |
| `taste_select` | 추구미 선택 | `style`, `selected_count`, `replay` |
| `taste_deselect` | 추구미 선택 해제 | `style`, `selected_count`, `replay` |
| `taste_limit_reached` | 3개가 찬 상태에서 추가 선택 | `style`, `selected_count`, `replay` |
| `taste_done` | 추구미 저장 완료 | `count` |
| `taste_later` | 나중에 고르기 | |
| `taste_save_failed` | 추구미 저장 실패 | `error_code`, `count`, `replay` |
| `ready_choice` | 준비 화면에서 다음 경로 선택 | `choice` |

## 옷장·옷 등록

| 이름 | 발생 시점 | 주요 속성 |
|---|---|---|
| `wardrobe_add_start` | 옷 추가 진입 | `via`, 사진 흐름은 `source`, `photo_count`, `batch`, `again` |
| `wardrobe_slot_select` | 부위 선택 | `slot` |
| `wardrobe_kind_select` | 종류 선택 | `slot`, `kind` |
| `wardrobe_color_select` | 색 선택 | `kind`, `color` |
| `wardrobe_fit_select` | 핏 선택 | `kind`, `fit` |
| `wardrobe_add_submit` | 옷장에 넣기/사진 처리 단계 | 직접 등록은 `slot`, `kind`, `color`, `fit`; 사진은 `via=photo`, `step`, 사진·옷·성공·실패 수, `duration_ms`, `retry` |
| `wardrobe_add_done` | 저장 성공 | `slot`, `kind`, `wardrobe_size`, 사진은 `via=photo`, `batch` |
| `wardrobe_add_failed` | 저장 실패/일괄 부분 실패 | `slot`, `kind`, `error_code`, 사진은 성공·실패 수와 `retry` |
| `wardrobe_milestone` | 1/3/5/10벌 도달 | `count`, `slots_covered` |
| `wardrobe_edit_start` | 편집 시작 | `wardrobe_size` |
| `wardrobe_delete_select` | 삭제할 옷 선택/해제 | `item_id`, `selected` |
| `wardrobe_delete_done` | 삭제 성공 | `delete_count`, `remaining_count` |
| `wardrobe_delete_failed` | 일부 삭제 실패 | `failed_count` |

옷 등록 중 이탈은 별도 이벤트를 억지로 만들지 않고 `screen_view/screen_leave`와 마지막 선택 이벤트를 연결해 계산한다.
사진 일괄 등록도 기존 네 이벤트를 재사용한다. `props`에는 수량·단계·처리 시간만 넣고 이미지, URI, 파일명, Base64를 넣지 않는다.

## 피드·저장·아카이브

| 이름 | 발생 시점 | 주요 속성 |
|---|---|---|
| `feed_load_done` | 실제 피드 로딩 성공 | `latency_ms`, `item_count` |
| `feed_load_failed` | 피드 로딩 실패 | `error_code`, `latency_ms` |
| `feed_scroll` | 25/50/75/100% 스크롤 도달 | `depth_percent`, `cards_seen` |
| `feed_card_impression` | 피드 카드가 실제 viewport에 들어옴 | `style_image_id`, `position`, `recommendation` |
| `feed_search` | 홈 검색 화면에서 글자로 찾기(추천 단어 누름·키보드 검색) | `query_length`, `result_count` (검색어 원문은 저장하지 않음) |
| `feed_filter_apply` | 홈 검색 화면에서 스타일·종류·색 칩 누름(다시 눌러 풀면 `filter_value=all`) | `filter_type`, `filter_value`, `result_count` |
| `feed_filter_clear` | 홈 검색 화면 [초기화] | `had_query`, `active_filter_count` |
| `photo_open` | 피드 사진 상세 진입 | `style_image_id` |
| `photo_save` | 저장 시도 | `style_image_id`, `place` |
| `photo_save_done` | 저장 성공 | `style_image_id`, `place`, `saved_count`(가능한 경로) |
| `photo_save_failed` | 저장 실패 | `style_image_id`, `place` |
| `archive_image_open` | 저장 사진 재조회 | `style_image_id` |
| `archive_filter_apply` | 연도·계절·스타일 필터 적용 | `filter_type`, `filter_value` |
| `archive_filter_clear` | 아카이브 필터 해제 | |
| `archive_zero_result` | 필터 결과 0건 | `year`, `season`, `style` |

`photo_save.place`:
- `feed`: 홈 카드 북마크
- `detail`: 상세 우측 북마크
- `compare`: 상세의 “저장하고 내 옷장과 비교”

피드 진입은 `screen_view(screen=feed)`, 모든 저장 진입은 `screen_view(screen=archive)`로 본다. `archive`로 전환할 때는 현재 `saved_count`도 해당 `screen_view` property에 함께 남긴다.

추구미 기반 자동 정렬 효과는 `feed_card_impression.recommendation = preferred | neighbor | other`로 본다. 검색·필터 결과에서도 이 순서는 유지된다.

## 상세·비교·결과

| 이름 | 발생 시점 | 주요 속성 |
|---|---|---|
| `style_detail_item_view` | 상세의 사진 속 아이템 렌더 | `item_id`, `kind`, `color` |
| `compare_open` | 상세에서 비교 버튼 클릭 | `style_image_id`, `was_saved` |
| `comparison_done` | 비교 준비 성공 | `style_image_id`, `latency_ms` |
| `comparison_failed` | 비교 실패 | `style_image_id`, `latency_ms`, `error_code` |
| `comparison_reopened` | 저장 사진 결과를 다시 열어 최신 옷장으로 재비교 | `style_image_id` |
| `comparison_empty_wardrobe` | 옷장 0벌 상태에서 결과 확인 | `style_image_id` |
| `result_view` | 비교 결과 표시 | `style_image_id`, `items`, `use`, `similar`, `substitute`, `need`, `wardrobe_size`, `outfits` |
| `result_scroll` | 결과 25/50/75/100% 도달 | `style_image_id`, `depth_percent` |
| `gap_item_impression` | 개별 판정 카드 렌더 | `style_image_id`, `item_id`, `gap_status` |
| `item_choice` | 비슷함/대체에서 활용·새로 찾기 선택 | `style_image_id`, `item_id`, `status`, `choice` |
| `outfit_section_view` | 코디 제안 섹션 표시 | `style_image_id`, `outfit_count` |
| `outfit_view` | 개별 코디 카드 표시 | `style_image_id`, `outfit_id` |
| `shop_link_click` | 상세·결과·코디·챗 쇼핑 링크 클릭 | `place`, `platform`, `match_type`, `kind`, `style_image_id` |
| `wardrobe_return_click` | 결과에서 옷장 보완 진입 | `reason`, `style_image_id` |

## 다음 행동 힌트

| 이벤트 | 의미 |
|---|---|
| `hint_view` | 말풍선 노출 |
| `hint_click` | 말풍선 CTA 클릭 |
| `hint_close` | × 닫기 |

현재 힌트:
- `closet_empty`: 0벌 → 옷 추가
- `home_after_closet`: 옷 등록 후 → 홈
- `save_compare`: 피드 저장 후 → 모든 저장
- `archive_open`: 모든 저장 → 비교 결과
- `result_chat`: 결과 → 챗봇

힌트 효과는 클릭률만 보지 않고 **힌트 노출 → 클릭 → 실제 목표 이벤트**까지 연결해 본다.

## 챗봇·마이

| 이름 | 발생 시점 | 주요 속성 |
|---|---|---|
| `chat_no_saved` | 저장 사진 없이 챗봇 진입 | |
| `chat_go_feed_click` | 빈 챗봇에서 피드 이동 | |
| `chat_picker_open` | 사진 바꾸기 열기 | `style_image_id` |
| `chat_image_select` | 대화할 사진 선택 | `style_image_id` |
| `chat_input_start` | 메시지 첫 입력 | `style_image_id` |
| `chat_send` | 질문 전송(원문 미저장) | `style_image_id`, `turn` |
| `chat_response_done` | 챗봇 응답 성공 | `latency_ms`, `product_count` |
| `chat_response_failed` | 챗봇 응답 실패 | `latency_ms`, `error_code` |
| `taste_edit_start` | 마이에서 추구미 다시 고르기 | `selected_count` |
| `tutorial_replay_start` | 튜토리얼 다시 보기 | |
| `logout_click` | 로그아웃 | |

# 파생지표

파생지표는 앱에서 중복 이벤트로 보내지 않고 위 원시 이벤트로 계산한다.

> evals 러너(`evals/run_evals.ts --live-chat`)는 챗봇 평가를 위해 `eval-`로 시작하는 `user_id`로 옷장과 저장 기록을 만든다. 이 사용자는 앱 이벤트를 보내지 않아 아래 쿼리의 `users`에 들어가지 않는다. `wardrobe_items`나 `hearts` 표를 직접 셀 때는 `where user_id not like 'eval-%'`로 뺀다.

## 1. Activation

정의: **옷장 5벌 이상 + 사진 저장 성공 1회 이상 + 비교 결과 확인 1회 이상**

```sql
with users as (
  select distinct user_id
  from public.user_events
  where user_id is not null
),
closet as (
  select user_id, count(*) as wardrobe_count
  from public.wardrobe_items
  group by user_id
),
saved as (
  select distinct user_id
  from public.user_events
  where name = 'photo_save_done' and user_id is not null
),
compared as (
  select distinct user_id
  from public.user_events
  where name = 'result_view' and user_id is not null
)
select
  count(*) as users,
  count(*) filter (
    where coalesce(c.wardrobe_count, 0) >= 5
      and s.user_id is not null
      and r.user_id is not null
  ) as activated_users,
  round(100.0 * count(*) filter (
    where coalesce(c.wardrobe_count, 0) >= 5
      and s.user_id is not null
      and r.user_id is not null
  ) / nullif(count(*), 0), 1) as activation_pct
from users u
left join closet c using (user_id)
left join saved s using (user_id)
left join compared r using (user_id);
```

## 2. Core Value 도달

정의: 사용자의 **첫 `result_view`**. 가입/로그인 이후 첫 비교까지 걸린 시간도 함께 본다.

```sql
with login as (
  select user_id, min(client_ts) as login_at
  from public.user_events
  where name = 'login_success' and user_id is not null
  group by user_id
),
core as (
  select user_id, min(client_ts) as core_at
  from public.user_events
  where name = 'result_view' and user_id is not null
  group by user_id
)
select
  count(*) as reached_users,
  percentile_cont(0.5) within group (order by extract(epoch from (c.core_at - l.login_at))) as median_seconds_to_core
from core c
join login l using (user_id);
```

## 3. Decision 도달

정의: 비교 후 `item_choice` 또는 `shop_link_click`이 한 번 이상 발생.

```sql
with compared as (
  select distinct user_id from public.user_events
  where name = 'result_view' and user_id is not null
),
decided as (
  select distinct user_id from public.user_events
  where name in ('item_choice', 'shop_link_click') and user_id is not null
)
select
  count(*) as compared_users,
  count(d.user_id) as decision_users,
  round(100.0 * count(d.user_id) / nullif(count(*), 0), 1) as decision_pct
from compared c
left join decided d using (user_id);
```

## 4. 핵심 퍼널과 이탈률

```sql
with u as (
  select distinct user_id from public.user_events where user_id is not null
),
steps as (
  select user_id,
    bool_or(name = 'login_success') as login,
    bool_or(name in ('taste_done','taste_later')) as taste,
    bool_or(name = 'wardrobe_add_done') as wardrobe,
    bool_or(name = 'photo_save_done') as saved,
    bool_or(name = 'result_view') as compared,
    bool_or(name in ('item_choice','shop_link_click')) as decided
  from public.user_events
  where user_id is not null
  group by user_id
)
select
  count(*) filter (where login) as login_users,
  count(*) filter (where login and taste) as taste_users,
  count(*) filter (where login and taste and wardrobe) as wardrobe_users,
  count(*) filter (where login and taste and wardrobe and saved) as saved_users,
  count(*) filter (where login and taste and wardrobe and saved and compared) as compared_users,
  count(*) filter (where login and taste and wardrobe and saved and compared and decided) as decision_users
from steps;
```

각 단계의 이탈률은 `1 - 다음 단계 사용자 수 / 이전 단계 사용자 수`로 계산한다.

## 5. 화면 체류시간

```sql
select
  props->>'screen' as screen,
  count(*) as leaves,
  round(avg((props->>'duration_ms')::numeric) / 1000, 1) as avg_seconds,
  round(percentile_cont(0.5) within group (order by (props->>'duration_ms')::numeric) / 1000, 1) as median_seconds,
  round(percentile_cont(0.95) within group (order by (props->>'duration_ms')::numeric) / 1000, 1) as p95_seconds
from public.user_events
where name = 'screen_leave'
group by 1
order by median_seconds desc;
```

`app_background`도 함께 보면 아무 행동 없이 앱을 떠난 화면을 확인할 수 있다.

## 6. 옷장 1 → 3 → 5 → 10벌 도달

```sql
select
  (props->>'count')::int as count,
  count(distinct user_id) as users
from public.user_events
where name = 'wardrobe_milestone' and user_id is not null
group by 1
order by 1;
```

## 7. 추구미 선택 vs 나중에 고르기

```sql
with cohort as (
  select user_id,
    case
      when bool_or(name = 'taste_done') then 'selected'
      when bool_or(name = 'taste_later') then 'skipped'
    end as taste_group,
    bool_or(name = 'result_view') as reached_compare
  from public.user_events
  where user_id is not null
  group by user_id
)
select taste_group,
  count(*) as users,
  round(100.0 * count(*) filter (where reached_compare) / nullif(count(*),0), 1) as compare_pct
from cohort
where taste_group is not null
group by taste_group;
```

## 8. 저장 경로별 비교 도달률

```sql
with saves as (
  select distinct user_id, session_id, props->>'style_image_id' as image_id, props->>'place' as place
  from public.user_events
  where name = 'photo_save_done'
),
results as (
  select distinct user_id, props->>'style_image_id' as image_id
  from public.user_events
  where name = 'result_view'
)
select s.place,
  count(*) as saves,
  count(*) filter (where r.user_id is not null) as reached_compare,
  round(100.0 * count(*) filter (where r.user_id is not null) / nullif(count(*),0), 1) as compare_pct
from saves s
left join results r on r.user_id = s.user_id and r.image_id = s.image_id
group by s.place;
```

## 9. 힌트 효과

```sql
select props->>'hint' as hint,
  count(*) filter (where name='hint_view') as views,
  count(*) filter (where name='hint_click') as clicks,
  count(*) filter (where name='hint_close') as closes,
  round(100.0 * count(*) filter (where name='hint_click') /
    nullif(count(*) filter (where name='hint_view'),0), 1) as click_pct
from public.user_events
where name in ('hint_view','hint_click','hint_close')
group by 1;
```

힌트의 실제 성공은 같은 세션에서 다음 목표 이벤트까지 연결해 본다. 화면 목표는 `name='screen_view'`와 `props->>'screen'` 조건을 함께 사용한다.
- `closet_empty` → `wardrobe_add_start`
- `home_after_closet` → `screen_view` + `screen=feed`
- `save_compare` → `screen_view` + `screen=archive`
- `archive_open` → `result_view`
- `result_chat` → `chat_send`

## 10. 피드 추천 노출 → 상세 → 저장

```sql
with imp as (
  select session_id, user_id, props->>'style_image_id' as image_id,
         props->>'recommendation' as recommendation
  from public.user_events
  where name='feed_card_impression'
),
opened as (
  select distinct session_id, props->>'style_image_id' as image_id
  from public.user_events where name='photo_open'
),
saved as (
  select distinct session_id, props->>'style_image_id' as image_id
  from public.user_events where name='photo_save_done'
)
select recommendation,
  count(*) as impressions,
  count(*) filter (where o.image_id is not null) as opens,
  count(*) filter (where s.image_id is not null) as saves,
  round(100.0 * count(*) filter (where o.image_id is not null) / nullif(count(*),0),1) as open_pct,
  round(100.0 * count(*) filter (where s.image_id is not null) / nullif(count(*),0),1) as save_pct
from imp i
left join opened o using (session_id, image_id)
left join saved s using (session_id, image_id)
group by recommendation;
```

사진 수가 적은 기간에는 이 지표를 의사결정 근거로 강하게 사용하지 않고, 데이터가 쌓인 뒤 활용한다.

### 추천 선택과 다음 날 알림

| 이벤트 | 의미 | 주요 props |
|---|---|---|
추천 핵심 퍼널은 `screen_view(screen=recommend) → recommendation_view → recommendation_choice`다. `recommendation_item_click`과 `recommendation_combo_view`는 과거 계약 수신만 유지하며 v2 핵심 퍼널에서는 제외한다.

| 이벤트 | 발생 시점 | 주요 속성 |
|---|---|---|
| `recommendation_view` | 실제 추천 카드가 표시됨. 동일 visit·추천·position 재렌더링은 한 번만 기록 | `visit_id`, `recommendation_id`, `recommendation_type`, `date`, `entry_source`, `weather_used`, `anchor_used`, `position` |
| `recommendation_empty` | 데이터 로딩은 성공했지만 추천 후보가 없음 | `visit_id`, `date`, `reason`, `entry_source` |
| `recommendation_failed` | 추천에 필요한 데이터 로딩 실패 | `visit_id`, `date`, `reason`, `entry_source` |
| `recommendation_next` | 다른 조합 탐색 | `visit_id`, `date`, `from_recommendation_id`, `to_recommendation_id`, `next_count` |
| `recommendation_anchor_select` | 특정 옷 기반 조합 선택/해제 | `visit_id`, `date`, `selected`, `slot` |
| `recommendation_date_change` | 추천 날짜 변경 | `visit_id`, `from_date`, `to_date` |
| `recommendation_choice` | 실제 노출 추천을 “이 룩으로 입기”로 확정 | `visit_id`, `recommendation_id`, `recommendation_type`, `date`, `position`, `next_count`, `weather_used`, `anchor_used` |

`recommendation_id`는 실제 추천 원본과 날짜·유형을 결정적으로 해시한 분석용 ID다. 원본 사용자 옷 ID를 이벤트에 보내지 않는다. 저장 사진 기반=`saved_photo`, 옷장 기반=`closet`, 특정 옷 기반=`anchor`, 피드 대체=`feed_fallback`으로 구분한다.
| `notification_prompt_view` | 다음 날 알림 제안 노출 | `platform` |
| `notification_consent` / `notification_decline` | 제안 동의/거절 | `platform` |
| `notification_permission` | 브라우저 권한 결과 | `result`, `platform` |
| `notification_schedule_done` | 서버 예약 저장 성공 | `scheduled_for`, `platform`, `schedule_reason` |
| `notification_schedule_failed` | 미지원·거절·요청 실패 | `reason`, `platform`, `schedule_reason`, 예외 실패 시 `stage`, `error` |
| `notification_cancel` | 사용자가 예약 취소 | `platform` |
| `notification_open` | 알림 클릭 URL로 추천 진입 | `source` |
| `notification_recommendation_reselect` | 알림 진입 뒤 현재 날짜 코디를 다시 선택 | `date` |

`schedule_reason`은 `initial`, `time_change`, `region_change`, `replacement` 중 하나다. 과거 행처럼 값이 없거나 허용값이 아니면 분석에서 `legacy_unknown`으로만 분류하며 원본 행은 변경하지 않는다. `scheduled_for`는 ISO 시각이고, Push endpoint·브라우저 구독 키·VAPID 키·위도·경도·지역명·원본 사용자 입력은 이벤트에 넣지 않는다. `notification_schedule_done`은 구독과 서버 예약 성공일 뿐 실제 기기 전달 성공이 아니다. 재방문율은 예정 시각이 지났고 조회 종료 시점에 취소·교체되지 않은 마지막 예약만 분모로 사용한다.

## 11. 비교·챗봇 응답시간

```sql
select name,
  round(avg((props->>'latency_ms')::numeric), 0) as avg_ms,
  round(percentile_cont(0.95) within group (order by (props->>'latency_ms')::numeric), 0) as p95_ms
from public.user_events
where name in ('comparison_done','chat_response_done')
group by name;
```

## 12. 재방문

```sql
with days as (
  select user_id,
    count(distinct (received_at at time zone 'Asia/Seoul')::date) as active_days
  from public.user_events
  where user_id is not null
  group by user_id
)
select
  count(*) as users,
  count(*) filter (where active_days >= 2) as revisit_users,
  round(100.0 * count(*) filter (where active_days >= 2) / nullif(count(*),0),1) as revisit_pct
from days;
```

## 13. 개선 전후 비교

화면을 바꿀 때마다 `analytics_version`을 바꾸거나 배포 환경에서 `EXPO_PUBLIC_ANALYTICS_VERSION`을 지정한다.

```sql
select
  props->>'analytics_version' as version,
  count(distinct session_id) as sessions,
  count(distinct session_id) filter (where name='result_view') as reached_result
from public.user_events
where props ? 'analytics_version'
group by 1
order by 1;
```

발표에서는 단순히 “기능을 추가했다”가 아니라 아래 형식으로 남긴다.

> 문제: 옷 1벌 등록 후 홈 이동 전 이탈률이 높았다.  
> 근거: `wardrobe_add_done → screen_view(screen=feed)` 전환율과 `screen_leave/app_background`에서 확인했다.  
> 변경: 홈 탭을 가리키는 다음 행동 힌트를 개선했다.  
> 결과: 다음 버전에서 이탈률 X% → Y%, 홈 진입까지 중앙시간 A초 → B초로 개선됐다.

## Action-oriented Chatbot 이벤트

`chat_entry`, `chat_message_sent`, `chat_intent_classified`, `chat_response_received`, `chat_result_impression`, `chat_action_impression`, `chat_action_clicked`, `chat_action_navigation_success`, `chat_action_completed`, `chat_action_failed`, `chat_action_abandoned`, `chat_reminder_accepted`, `chat_reminder_scheduled`, `chat_reminder_opened`를 사용한다. 진입은 `entry_source=chat_button|chat_hint|comparison|direct`, 질문·응답은 `request_id`, Action 생명주기는 서버 발급 `action_id`로 연결한다. 복합 의도는 `intent_primary`, `intent_secondary`, `intent_count`의 제한된 형식으로 기록하고 `action_required`와 실제 `has_actions`를 구분한다. 원본 질문·전체 답변·사진·인증 정보·Push subscription은 보내지 않는다. `chat_send`·`chat_response_done`은 과거 호환용으로 계속 수신하지만 v2 분석에서 새 이벤트와 합산하지 않는다. 화면 이동 성공은 클릭 직후가 아니라 실제 목적지 화면 진입 시 기록하며, 외부 링크는 브라우저 열기 성공을 기준으로 한다.

## 사용자 분석 분류

`analytics_user_cohorts`는 Auth UUID별 `participant | team | synthetic | unclassified`를 service-role 전용으로 관리한다. 신규 자동 가입만 근거가 명확하므로 `participant`가 기본이고, 기존 계정은 행이 없으면 `unclassified`다. 일반 클라이언트에는 조회·수정 권한이 없다. 운영자는 `npm run analytics:set-cohort -- <auth-uuid> <cohort>`를 서버 환경에서 실행한다.
