import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { analyzeJourneys } from "../src/fulljoin/journey_metrics.ts";
import { eventBatchSchema } from "../src/fulljoin/events.ts";

const base = Date.parse("2026-11-29T00:00:00.000Z");
let sequence = 0;
const event = (name, props = {}, user = "11111111-1111-4111-8111-111111111111") => ({
  received_at: new Date(base + sequence++ * 1_000).toISOString(), client_ts: null,
  device_id: `device-${user.slice(0, 8)}`, session_id: `session-${user.slice(0, 8)}`,
  platform: "web", user_id: user, user_cohort: "participant", name,
  props: { analytics_version: "2026-11-29-beta-v2", ...props },
});

const events = [
  event("screen_view", { screen: "recommend" }),
  event("recommendation_view", { visit_id: "visit-1", recommendation_id: "closet:a", recommendation_type: "closet", position: 1 }),
  event("recommendation_view", { visit_id: "visit-1", recommendation_id: "closet:a", recommendation_type: "closet", position: 1 }),
  event("recommendation_next", { visit_id: "visit-1", from_recommendation_id: "closet:a", to_recommendation_id: "closet:b", next_count: 1 }),
  event("recommendation_view", { visit_id: "visit-1", recommendation_id: "closet:b", recommendation_type: "closet", position: 2 }),
  event("recommendation_choice", { visit_id: "visit-1", recommendation_id: "closet:b", recommendation_type: "closet", position: 2, next_count: 1 }),
  event("screen_view", { screen: "recommend" }, "22222222-2222-4222-8222-222222222222"),
  event("recommendation_empty", { visit_id: "visit-2", reason: "empty_wardrobe" }, "22222222-2222-4222-8222-222222222222"),
  event("chat_message_sent", { request_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", has_photo_context: false }),
  event("chat_intent_classified", { request_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", intent_primary: "general_question", action_required: false }),
  event("chat_response_received", { request_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", intent_primary: "general_question", action_required: false, has_actions: false }),
  event("chat_message_sent", { request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", has_photo_context: true }),
  event("chat_intent_classified", { request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", intent_primary: "compare_saved_style", intent_secondary: "find_similar_item", action_required: true }),
  event("chat_response_received", { request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", intent_primary: "compare_saved_style", action_required: true, has_actions: true }),
  event("chat_action_impression", { request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", action_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", action_type: "OPEN_COMPARISON" }),
  event("chat_action_impression", { request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", action_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", action_type: "OPEN_PRODUCT_SEARCH" }),
  event("chat_action_clicked", { request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", action_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", action_type: "OPEN_COMPARISON" }),
  event("chat_action_navigation_success", { action_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", action_type: "OPEN_COMPARISON" }),
  event("chat_action_completed", { action_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", action_type: "OPEN_COMPARISON" }),
];

const options = { unit: "user", startKey: null, depth: 5, minimumCount: 1, includeTests: false,
  platform: null, appVersion: null, analyticsVersion: "2026-11-29-beta-v2", cohort: "all", userCohort: "participant" };
const range = { from: new Date(base - 1).toISOString(), to: new Date(base + 60_000).toISOString() };
const result = analyzeJourneys(events, [], range, options);
assert.equal(result.recommendation_metrics.exposure_visits, 1, "동일 추천 재렌더링은 visit 노출을 늘리지 않는다");
assert.equal(result.recommendation_metrics.choice_visits, 1, "확정은 같은 visit/recommendation 노출과 연결한다");
assert.equal(result.recommendation_metrics.first_recommendation_acceptance_rate_pct, 0, "두 번째 조합 확정은 첫 추천 확정이 아니다");
assert.equal(result.recommendation_metrics.empty_visits, 1, "후보 없음은 API 실패와 별도 집계한다");
assert.equal(result.chat_action_metrics.questions, 2, "질문은 request_id 단위로 센다");
assert.equal(result.chat_action_metrics.responses_with_actions, 1, "복수 CTA도 Action 제공 응답은 한 번만 센다");
assert.equal(result.chat_action_metrics.action_offer_rate_pct, 50, "전체 응답 Action 제공률은 100%를 넘지 않는다");
assert.equal(result.chat_action_metrics.required_action_offer_rate_pct, 100, "Action 필요 응답 분모를 별도로 사용한다");
assert.equal(result.chat_action_metrics.action_click_rate_pct, 50, "Action별 노출과 클릭은 action_id로 연결한다");
assert.equal(result.chat_action_metrics.navigation_successes, 1, "클릭한 동일 Action의 목적지 진입만 연결한다");
assert.deepEqual(result.sequential_funnels.find((funnel) => funnel.key === "chat")?.stages.map((stage) => stage.users), [2, 2, 2, 1, 1, 1, 1], "챗봇 퍼널은 서로 다른 request/action을 섞지 않는다");
assert.deepEqual(result.sequential_funnels.find((funnel) => funnel.key === "recommendation")?.stages.map((stage) => stage.users), [2, 1, 1], "추천 퍼널은 후보 없음 visit과 실제 노출·확정을 구분한다");

const teamEvent = { ...event("recommendation_view", { visit_id: "team", recommendation_id: "closet:team", recommendation_type: "closet", position: 1 }), user_cohort: "team" };
const participantOnly = analyzeJourneys([...events, teamEvent], [], { ...range, to: new Date(base + 120_000).toISOString() }, options);
assert.equal(participantOnly.recommendation_metrics.exposure_visits, 1, "participant 기본 필터에서 team 이벤트를 제외한다");

const tooManyProps = Object.fromEntries(Array.from({ length: 13 }, (_, index) => [`prop_${String.fromCharCode(97 + index)}`, index]));
assert.equal(eventBatchSchema.safeParse({ device_id: "device-contract", session_id: "session-contract", platform: "web",
  events: [{ name: "recommendation_view", props: tooManyProps }] }).success, false, "서버 property 상한을 초과한 이벤트를 거부한다");

const migration = readFileSync(new URL("../supabase/migrations/20261129104118_analytics_user_cohorts.sql", import.meta.url), "utf8");
assert.match(migration, /enable row level security/u);
assert.match(migration, /revoke all on table public\.analytics_user_cohorts from public, anon, authenticated/u);
assert.match(migration, /values \(p_auth_user_id, 'participant'\)/u);
const mobileEvents = readFileSync(new URL("../mobile/src/data/events.ts", import.meta.url), "utf8");
assert.match(mobileEvents, /2026-11-29-beta-v2/u);
assert.match(mobileEvents, /MAX_CUSTOM_EVENT_PROPS = 9/u);

console.log("Analytics v2 regression checks passed.");
