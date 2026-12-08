import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const daysIndex = args.indexOf("--days");
const retentionDays = Number(daysIndex >= 0 ? args[daysIndex + 1] : process.env.TRACE_RETENTION_DAYS ?? "30");
if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365) {
  throw new Error("--days must be an integer between 1 and 365");
}
if (execute && !args.includes("--confirm-30-day-policy")) {
  throw new Error("--execute requires --confirm-30-day-policy");
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const countQuery = await db.from("llm_request_traces")
  .select("request_id", { count: "exact", head: true })
  .lt("requested_at", cutoff);
if (countQuery.error !== null) throw countQuery.error;

if (!execute) {
  console.log(JSON.stringify({ mode: "dry-run", retention_days: retentionDays, cutoff, eligible_rows: countQuery.count ?? 0 }));
  process.exit(0);
}

const deleted = await db.from("llm_request_traces").delete().lt("requested_at", cutoff);
if (deleted.error !== null) throw deleted.error;
const remaining = await db.from("llm_request_traces")
  .select("request_id", { count: "exact", head: true })
  .lt("requested_at", cutoff);
if (remaining.error !== null) throw remaining.error;
if ((remaining.count ?? 0) !== 0) throw new Error("trace retention deletion did not remove every eligible row");
console.log(JSON.stringify({ mode: "execute", retention_days: retentionDays, cutoff, deleted_rows: countQuery.count ?? 0 }));
