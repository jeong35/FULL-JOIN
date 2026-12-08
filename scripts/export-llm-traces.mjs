import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

import { sanitizeTraceValue } from "../src/fulljoin/llm_trace.ts";

const args = process.argv.slice(2);
const argValue = (name, fallback = null) => {
  const index = args.indexOf(name);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
};

const source = argValue("--source", "all");
if (!["all", "operational", "synthetic"].includes(source)) {
  throw new Error("--source must be all, operational, or synthetic");
}
const since = argValue("--since");
if (since !== null && Number.isNaN(Date.parse(since))) throw new Error("--since must be an ISO date-time");
const errorsOnly = args.includes("--errors-only");
const append = args.includes("--append");
const requestId = argValue("--request-id");
if (requestId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(requestId)) {
  throw new Error("--request-id must be a UUID");
}
const outputPath = resolve(argValue("--output", "logs/trace.jsonl"));
const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}

const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const pageSize = 500;
const rows = [];
for (let from = 0; ; from += pageSize) {
  let query = db.from("llm_request_traces")
    .select("request_id,trace_source,feature,requested_at,safe_input,steps,safe_output,model,prompt_version,release_git_sha,latency_ms,error,error_type,recorded_at")
    .order("requested_at", { ascending: true })
    .order("request_id", { ascending: true })
    .range(from, from + pageSize - 1);
  if (source !== "all") query = query.eq("trace_source", source);
  if (since !== null) query = query.gte("requested_at", new Date(since).toISOString());
  if (errorsOnly) query = query.eq("error", true);
  if (requestId !== null) query = query.eq("request_id", requestId);
  const { data, error } = await query;
  if (error !== null) throw error;
  rows.push(...(data ?? []));
  if ((data?.length ?? 0) < pageSize) break;
}

mkdirSync(dirname(outputPath), { recursive: true });
// DB writes are already allowlisted, but export sanitizes JSON fields again so a
// manually inserted row cannot place raw private text in the filesystem snapshot.
const exportRows = rows.map((row) => ({
  ...row,
  safe_input: sanitizeTraceValue(row.safe_input),
  steps: sanitizeTraceValue(row.steps),
  safe_output: sanitizeTraceValue(row.safe_output),
}));
const existingRows = append && existsSync(outputPath)
  ? readFileSync(outputPath, "utf8").split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line))
  : [];
const merged = new Map(existingRows.map((row) => [row.request_id, row]));
for (const row of exportRows) merged.set(row.request_id, row);
const outputRows = [...merged.values()].sort((left, right) =>
  String(left.requested_at).localeCompare(String(right.requested_at)) || String(left.request_id).localeCompare(String(right.request_id)));
const jsonl = outputRows.map((row) => JSON.stringify(row)).join("\n");
writeFileSync(outputPath, jsonl === "" ? "" : `${jsonl}\n`, "utf8");
console.log(`Exported ${exportRows.length} ${source} traces; ${outputRows.length} total rows in ${outputPath}`);
