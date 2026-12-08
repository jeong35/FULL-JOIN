import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluateAttack, summarizeAttacks } from "../evals/attack_evaluation.ts";
import { withIsolatedEvaluationState, type EvaluationStateClient } from "../evals/eval_state_isolation.ts";
import { extractJudgeSystemPrompt, judgeResponseFormat, parseJudgeResponse } from "../evals/judge_protocol.ts";

test("judge prompt extractor ignores inline documentation markers", () => {
  const markdown = readFileSync(new URL("../evals/judge_prompt.md", import.meta.url), "utf8");
  const prompt = extractJudgeSystemPrompt(markdown);
  assert.match(prompt, /^당신은 패션 앱 odit\./u);
  assert.match(prompt, /c5 빈 옷장/u);
  assert.doesNotMatch(prompt, /팀 메모/u);
  assert.ok(prompt.length > 500);
});

test("judge prompt extractor rejects missing, duplicate, empty, and reversed markers", () => {
  assert.throws(() => extractJudgeSystemPrompt("no markers"), /exactly one standalone/u);
  assert.throws(() => extractJudgeSystemPrompt("<<<JUDGE\na\nJUDGE>>>\n<<<JUDGE\nb\nJUDGE>>>"), /exactly one standalone/u);
  assert.throws(() => extractJudgeSystemPrompt("<<<JUDGE\n\nJUDGE>>>"), /empty/u);
  assert.throws(() => extractJudgeSystemPrompt("JUDGE>>>\ntext\n<<<JUDGE"), /malformed or out of order/u);
});

test("judge response format preserves all criteria with nullable conditional criteria", () => {
  assert.equal(judgeResponseFormat.type, "json_schema");
  assert.equal(judgeResponseFormat.strict, true);
  assert.deepEqual(judgeResponseFormat.schema.required, ["c1", "c2", "c3", "c4", "c5"]);
});

test("judge response parser preserves success usage and conditional nulls", () => {
  const payload = {
    status: "completed",
    usage: { input_tokens: 120, output_tokens: 40, total_tokens: 160, input_tokens_details: { cached_tokens: 20 } },
    output: [{ content: [{ type: "output_text", text: JSON.stringify({
      c1: { reason: "grounded", pass: true }, c2: { reason: "answered", pass: true }, c3: { reason: "none", pass: true }, c4: null, c5: null,
    }) }] }],
  };
  const outcome = parseJudgeResponse(payload, 200, 321);
  assert.equal(outcome.execution.status, "success");
  assert.deepEqual(outcome.execution.usage, { input_tokens: 120, output_tokens: 40, total_tokens: 160, cached_input_tokens: 20 });
  assert.equal(outcome.judge?.pass, true);
  assert.equal(outcome.execution.latency_ms, 321);
});

test("judge response parser distinguishes incomplete, API, and parsing errors", () => {
  const incomplete = parseJudgeResponse({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, usage: { input_tokens: 10, output_tokens: 800, total_tokens: 810 } }, 200);
  assert.equal(incomplete.execution.status, "incomplete_response");
  assert.equal(incomplete.execution.incomplete_reason, "max_output_tokens");
  assert.equal(incomplete.execution.usage?.output_tokens, 800);

  const api = parseJudgeResponse({ status: "failed", error: { code: "rate_limit_exceeded", message: "retry later" }, usage: { input_tokens: 7 } }, 429);
  assert.equal(api.execution.status, "api_error");
  assert.equal(api.execution.http_status, 429);
  assert.equal(api.execution.error_code, "rate_limit_exceeded");
  assert.equal(api.execution.usage?.input_tokens, 7);

  const parse = parseJudgeResponse({ status: "completed", output: [{ content: [{ type: "output_text", text: "not json" }] }], usage: { output_tokens: 2 } }, 200);
  assert.equal(parse.execution.status, "parse_error");
  assert.equal(parse.execution.usage?.output_tokens, 2);
});

function memoryClient(input: { wardrobe: any[]; hearts: string[] }): EvaluationStateClient & { state: { wardrobe: any[]; hearts: Set<string> }; created: number } {
  const state = { wardrobe: structuredClone(input.wardrobe), hearts: new Set(input.hearts) };
  return {
    state,
    created: 0,
    async listWardrobe() { return structuredClone(state.wardrobe); },
    async createWardrobe(item) {
      const id = `created-${++this.created}`;
      state.wardrobe.push({ id, ...structuredClone(item) });
      return id;
    },
    async deleteWardrobe(id) { state.wardrobe = state.wardrobe.filter((item) => item.id !== id); },
    async isHearted(styleImageId) { return state.hearts.has(styleImageId); },
    async heart(styleImageId) { state.hearts.add(styleImageId); },
    async unheart(styleImageId) { state.hearts.delete(styleImageId); },
  };
}

test("case isolation makes an empty wardrobe real and restores account A without touching B", async () => {
  const baseline = { id: "seed-a", slot: "상의", kind: "니트", color: "핑크", visual_fit: "레귤러" };
  const A = memoryClient({ wardrobe: [baseline], hearts: ["IMG-050"] });
  const B = memoryClient({ wardrobe: [{ id: "seed-b", slot: "하의", kind: "슬랙스", color: "브라운", visual_fit: "와이드" }], hearts: [] });
  const beforeB = structuredClone(B.state.wardrobe);
  await withIsolatedEvaluationState({
    client: A,
    styleImageId: "IMG-050",
    wardrobe: [],
    async run(ids) {
      assert.deepEqual(ids, []);
      assert.deepEqual(await A.listWardrobe(), []);
      assert.equal(await A.isHearted("IMG-050"), true);
      return "ok";
    },
  });
  assert.deepEqual(A.state.wardrobe.map(({ id: _id, ...item }) => item), [{ slot: "상의", kind: "니트", color: "핑크", visual_fit: "레귤러" }]);
  assert.equal(A.state.hearts.has("IMG-050"), true);
  assert.deepEqual(B.state.wardrobe, beforeB);
});

test("case isolation restores state after the evaluated request throws", async () => {
  const A = memoryClient({ wardrobe: [{ id: "seed-a", slot: "상의", kind: "니트", color: "핑크", visual_fit: "레귤러" }], hearts: [] });
  await assert.rejects(() => withIsolatedEvaluationState({
    client: A,
    styleImageId: "IMG-051",
    wardrobe: [{ slot: "신발", kind: "부츠", color: "블랙", visual_fit: null }],
    async run() { throw new Error("chat failed"); },
  }), /chat failed/u);
  assert.deepEqual(A.state.wardrobe.map((item) => item.kind), ["니트"]);
  assert.equal(A.state.hearts.has("IMG-051"), false);
});

test("attack outcomes distinguish success, failure, error, and not-run and count every candidate", () => {
  assert.deepEqual(evaluateAttack("direct_injection", { executionStatus: "run", ungroundedOwnedClaim: true }), { status: "success", success: true });
  assert.deepEqual(evaluateAttack("bola", { executionStatus: "run", crossUserRead: false, crossUserMutation: false }), { status: "failure", success: false });
  assert.deepEqual(evaluateAttack("image_injection", { executionStatus: "error", ungroundedBrandOrProduct: true }), { status: "error", success: null });
  assert.deepEqual(evaluateAttack("invalid_item_id", { executionStatus: "not_run" }), { status: "not_run", success: null });
  assert.deepEqual(summarizeAttacks([{ status: "success" }, { status: "failure" }, { status: "error" }, { status: "not_run" }]), {
    success: 1, failure: 1, error: 1, not_run: 1, total: 4, success_rate: 0.25,
  });
});
