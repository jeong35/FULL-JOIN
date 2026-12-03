import assert from "node:assert/strict";

import { buildLlmOperationMetric } from "../src/fulljoin/llm_observability.ts";
import { LlmTraceCollector, sanitizeTraceValue, syntheticEvaluationCaseId, traceSourceForHeaders } from "../src/fulljoin/llm_trace.ts";

const syntheticToken = "synthetic-trace-token-123456789";
assert.equal(traceSourceForHeaders({ requested_source: "synthetic", provided_token: syntheticToken, expected_token: syntheticToken }), "synthetic");
assert.equal(traceSourceForHeaders({ requested_source: "synthetic", provided_token: "wrong", expected_token: syntheticToken }), "operational");
assert.equal(traceSourceForHeaders({ requested_source: null, provided_token: null, expected_token: syntheticToken }), "operational");
assert.equal(syntheticEvaluationCaseId({ trace_source: "synthetic", header_value: "i1" }), "i1");
assert.equal(syntheticEvaluationCaseId({ trace_source: "operational", header_value: "i1" }), null);
assert.equal(syntheticEvaluationCaseId({ trace_source: "synthetic", header_value: "../../private" }), null);

const success = new LlmTraceCollector({
  request_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  trace_source: "synthetic",
  feature: "chat",
  prompt_version: "chat-response-v3",
  release_git_sha: "1234567",
  now: new Date("2026-12-02T09:00:00.000Z"),
  started_at: 10,
});
success.setInput({ evaluation_case_id: "i2" });
success.setInput({ message_length: 12, wardrobe_items: 2, raw_message: "do not store me" });
success.step("validate_request", "success");
success.step("openai_chat", "skipped", { reason: "grounded_response" }, 3);
const successRecord = success.finish({
  safe_output: { answer_source: "grounded", answer_length: 42 },
  finished_at: 25,
});
assert.equal(successRecord.error, false);
assert.equal(successRecord.trace_source, "synthetic");
assert.equal(successRecord.latency_ms, 15);
assert.equal(successRecord.safe_input.message_length, 12);
assert.equal(successRecord.safe_input.evaluation_case_id, "i2");
assert.equal(successRecord.safe_input.raw_message, "[REDACTED]");

const failure = new LlmTraceCollector({
  request_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  trace_source: "operational",
  feature: "style_tagging",
  prompt_version: "style-analysis-v1",
  release_git_sha: null,
  now: new Date("2026-12-02T09:01:00.000Z"),
  started_at: 100,
});
failure.setInput({ caption_length: 5, authorization: "Bearer secret", image_path: "private/photo.jpg" });
failure.step("openai_analysis", "failure", { error_type: "timeout" }, 1000);
const failureRecord = failure.finish({
  safe_output: { http_status: 502 },
  model: "gpt-4.1-mini-2025-04-14",
  error_type: "timeout",
  finished_at: 1200,
});
assert.equal(failureRecord.error, true);
assert.equal(failureRecord.error_type, "timeout");
assert.equal(failureRecord.safe_input.caption_length, 5);
assert.equal(failureRecord.safe_input.authorization, "[REDACTED]");
assert.equal(failureRecord.safe_input.image_path, "[REDACTED]");

const serialized = JSON.stringify([successRecord, failureRecord, sanitizeTraceValue({
  api_key: "sk-abcdefghijklmnop",
  email: "person@example.com",
  phone: "010-1234-5678",
  external_url: "https://example.com/private",
})]);
assert.doesNotMatch(serialized, /do not store me|private\/photo|sk-abcdefghijklmnop|person@example\.com|010-1234-5678|example\.com/u);

const metric = buildLlmOperationMetric({
  request_id: successRecord.request_id,
  feature: "chat",
  response_mode: "grounded",
  prompt_version: "chat-response-v3",
  status: "grounded",
  latency_ms: 15,
});
assert.equal(metric.request_id, successRecord.request_id);
assert.equal(metric.llm_called, false);

console.log("LLM trace success/failure, redaction, synthetic labeling, and metric linkage are valid.");
