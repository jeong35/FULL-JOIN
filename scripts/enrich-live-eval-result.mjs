import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

const resultPath = resolve(process.argv[2] ?? "");
if (!process.argv[2]) throw new Error("usage: node scripts/enrich-live-eval-result.mjs <result.json>");
const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const report = JSON.parse(readFileSync(resultPath, "utf8"));
const startedAt = report.reproducibility?.started_at;
const completedAt = report.reproducibility?.completed_at;
if (!startedAt || !completedAt) throw new Error("result reproducibility timestamps are required");
const liveCases = report.cases.filter((entry) => ["live_tagging", "live_chat"].includes(entry.mode));
const liveCaseIds = new Set(liveCases.map((entry) => entry.id));

const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const { data: traceRows, error: traceError } = await db.from("llm_request_traces")
  .select("request_id,trace_source,feature,requested_at,safe_input,model,prompt_version,release_git_sha,latency_ms,error,error_type")
  .gte("requested_at", startedAt)
  .lte("requested_at", completedAt)
  .order("requested_at");
if (traceError) throw traceError;
const traces = (traceRows ?? []).filter((row) => liveCaseIds.has(row.safe_input?.evaluation_case_id));
const requestIds = traces.map((row) => row.request_id);
const { data: metricRows, error: metricError } = requestIds.length === 0
  ? { data: [], error: null }
  : await db.from("llm_operation_metrics")
    .select("request_id,response_mode,llm_called,status,http_status,input_tokens,cached_input_tokens,output_tokens,estimated_cost_usd,fallback_used,fallback_reason")
    .in("request_id", requestIds);
if (metricError) throw metricError;
const metricsByRequest = new Map((metricRows ?? []).map((row) => [row.request_id, row]));
const traceByCase = new Map(traces.map((row) => [row.safe_input.evaluation_case_id, row]));

for (const entry of liveCases) {
  const trace = traceByCase.get(entry.id);
  if (!trace) continue;
  const metric = metricsByRequest.get(trace.request_id);
  entry.service_trace = {
    request_id: trace.request_id,
    trace_source: trace.trace_source,
    feature: trace.feature,
    requested_at: trace.requested_at,
    model: trace.model,
    prompt_version: trace.prompt_version,
    release_git_sha: trace.release_git_sha,
    latency_ms: trace.latency_ms,
    error: trace.error,
    error_type: trace.error_type,
    response_mode: metric?.response_mode ?? null,
    llm_called: metric?.llm_called ?? null,
    status: metric?.status ?? null,
    http_status: metric?.http_status ?? null,
    usage: metric === undefined ? null : {
      input_tokens: metric.input_tokens,
      cached_input_tokens: metric.cached_input_tokens,
      output_tokens: metric.output_tokens,
    },
    estimated_cost_usd: metric?.estimated_cost_usd === undefined ? null : Number(metric.estimated_cost_usd),
    fallback_used: metric?.fallback_used ?? null,
    fallback_reason: metric?.fallback_reason ?? null,
  };
}

const serviceMetrics = [...metricsByRequest.values()];
const judgeExecutions = liveCases.map((entry) => entry.judge_execution).filter((entry) => entry?.status === "success");
const sum = (rows, field) => rows.reduce((total, row) => total + (Number(row?.[field]) || 0), 0);
const serviceCost = serviceMetrics.reduce((total, row) => total + (Number(row.estimated_cost_usd) || 0), 0);
const judgeInput = judgeExecutions.reduce((total, row) => total + (Number(row.usage?.input_tokens) || 0), 0);
const judgeOutput = judgeExecutions.reduce((total, row) => total + (Number(row.usage?.output_tokens) || 0), 0);
const judgeCost = judgeInput * 0.40 / 1_000_000 + judgeOutput * 1.60 / 1_000_000;
report.live_evaluation_observability = {
  service_requests: traces.length,
  judge_requests: judgeExecutions.length,
  total_provider_requests: traces.filter((row) => metricsByRequest.get(row.request_id)?.llm_called === true).length + judgeExecutions.length,
  service_usage: {
    input_tokens: sum(serviceMetrics, "input_tokens"),
    cached_input_tokens: sum(serviceMetrics, "cached_input_tokens"),
    output_tokens: sum(serviceMetrics, "output_tokens"),
    estimated_cost_usd: Number(serviceCost.toFixed(8)),
  },
  judge_usage: {
    input_tokens: judgeInput,
    output_tokens: judgeOutput,
    estimated_cost_usd: Number(judgeCost.toFixed(8)),
    pricing: "gpt-4.1-mini-2025-04-14 standard ($0.40 input/$1.60 output per 1M tokens)",
  },
  total_estimated_cost_usd: Number((serviceCost + judgeCost).toFixed(8)),
  note: "Service invalid-output metrics may report zero usage when the provider response could not be parsed; the total is the recorded estimate.",
};

writeFileSync(resultPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(`Enriched ${liveCases.filter((entry) => entry.service_trace).length}/${liveCases.length} live cases in ${resultPath}`);
