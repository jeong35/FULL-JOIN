import assert from "node:assert/strict";
import { LlmRequestLimitMock } from "../src/fulljoin/llm_request_limit.ts";

// These values verify mechanics only; they are not an approved service policy.
const mockLimit = 10;
const limiter = new LlmRequestLimitMock({ limit: mockLimit, window_ms: 60_000 });
const decisions = Array.from({ length: 20 }, (_, index) => limiter.consume("synthetic-eval-user", index * 100));

assert.equal(decisions.filter((decision) => decision.allowed).length, mockLimit);
assert.equal(decisions.filter((decision) => !decision.allowed).length, 20 - mockLimit);
assert.equal(decisions.at(mockLimit - 1)?.remaining, 0);
assert.equal(decisions.at(mockLimit)?.allowed, false);
assert.ok((decisions.at(mockLimit)?.retry_after_ms ?? 0) > 0);

const isolated = limiter.consume("different-user", 1_100);
assert.equal(isolated.allowed, true);
assert.equal(isolated.remaining, mockLimit - 1);

const reset = limiter.consume("synthetic-eval-user", 60_000);
assert.equal(reset.allowed, true);
assert.equal(reset.remaining, mockLimit - 1);

console.log("LLM request-limit mock: 20 attempts, 10 allowed, 10 blocked; subject isolation and window reset verified");
