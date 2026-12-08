import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const EXPECTED_STAGING_REF = "ylbrssggfzuzyhgdhehu";
const envPath = resolve(".env");
if (existsSync(envPath)) throw new Error(".env already exists; refusing to overwrite it");

const adminToken = randomBytes(32).toString("hex");
const traceToken = randomBytes(32).toString("hex");
const lines = [
  "EVAL_TARGET_ENV=staging",
  `EVAL_API_BASE=https://${EXPECTED_STAGING_REF}.supabase.co/functions/v1/api`,
  `EVAL_ANALYZE_ADMIN_TOKEN=${adminToken}`,
  `EVAL_TRACE_TOKEN=${traceToken}`,
  "EVAL_AUTH_SESSIONS_FILE=evals/staging-auth-sessions.local.json",
  "EVAL_TAGGING_INPUTS_FILE=evals/live-tagging.local.json",
  "EVAL_MAX_LLM_REQUESTS=21",
  "EVAL_JUDGE_MAX_OUTPUT_TOKENS=800",
  "EVAL_REQUEST_DELAY_MS=500",
  "EVAL_COST_CAP_USD=5",
  "TRACE_RETENTION_DAYS=30",
  "EVAL_JUDGE_MODEL=gpt-4.1-mini-2025-04-14",
  "",
];
writeFileSync(envPath, lines.join("\n"), { encoding: "utf8", flag: "wx", mode: 0o600 });
chmodSync(envPath, 0o600);

const secretDirectory = mkdtempSync(join(tmpdir(), "fulljoin-staging-secrets-"));
const serverEnvPath = join(secretDirectory, "edge.env");
writeFileSync(serverEnvPath, [
  `ANALYZE_ADMIN_TOKEN=${adminToken}`,
  `TRACE_SYNTHETIC_TOKEN=${traceToken}`,
  "OPENAI_MODEL=gpt-4.1-mini-2025-04-14",
  "OPENAI_CHAT_MODEL=gpt-4.1-mini-2025-04-14",
  "",
].join("\n"), { encoding: "utf8", flag: "wx", mode: 0o600 });
chmodSync(serverEnvPath, 0o600);

console.log(JSON.stringify({ env_file: envPath, server_env_file: serverEnvPath }));
