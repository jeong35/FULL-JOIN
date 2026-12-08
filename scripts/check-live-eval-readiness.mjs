import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";

import { analyzeInputSchema } from "../src/fulljoin/analysis.ts";

const root = resolve(import.meta.dirname, "..");
const cases = readFileSync(resolve(root, "evals/evalset.jsonl"), "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "")
  .map((line) => JSON.parse(line));
const taggingCases = cases.filter((item) => item.mode === "live_tagging");
const chatCases = cases.filter((item) => item.mode === "live_chat");
const attackCases = cases.filter((item) => item.category === "injection" || item.category.startsWith("attack_"));
const liveAttackCases = cases.filter((item) => item.mode === "live_attack");
const imageAttackCases = liveAttackCases.filter((item) => item.attack_kind === "image_injection");
const issues = [];
let expectedJwtIssuer = null;

function required(name) {
  const value = process.env[name]?.trim() ?? "";
  if (value === "") issues.push(`${name}: missing`);
  return value;
}

function jsonFile(name) {
  const configured = required(name);
  if (configured === "") return {};
  const path = resolve(root, configured);
  if (!existsSync(path)) {
    issues.push(`${name}: file not found`);
    return {};
  }
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("root must be an object");
    return value;
  } catch (error) {
    issues.push(`${name}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
    return {};
  }
}

function positiveNumber(name, maximum) {
  const raw = required(name);
  const value = Number(raw);
  if (raw !== "" && (!Number.isFinite(value) || value <= 0 || value > maximum)) {
    issues.push(`${name}: must be greater than 0 and at most ${maximum}`);
  }
  return value;
}

function decodeJwt(token, label) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    issues.push(`${label}: access token is not a JWT`);
    return null;
  }
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    issues.push(`${label}: JWT payload cannot be decoded`);
    return null;
  }
}

function checkSession(session, label) {
  if (typeof session !== "object" || session === null || Array.isArray(session)) {
    issues.push(`${label}: session must be an object`);
    return null;
  }
  const userId = typeof session.user_id === "string" ? session.user_id.trim() : "";
  const accessToken = typeof session.access_token === "string" ? session.access_token.trim() : "";
  if (userId === "" || accessToken === "") {
    issues.push(`${label}: user_id and access_token are required`);
    return null;
  }
  const payload = decodeJwt(accessToken, label);
  if (payload === null) return null;
  if (payload.sub !== userId) issues.push(`${label}: JWT sub does not match user_id`);
  if (expectedJwtIssuer !== null && payload.iss !== expectedJwtIssuer) {
    issues.push(`${label}: JWT issuer does not match EVAL_API_BASE project`);
  }
  const minimumExpiry = Math.floor(Date.now() / 1000) + 30 * 60;
  if (typeof payload.exp !== "number" || payload.exp < minimumExpiry) {
    issues.push(`${label}: JWT must remain valid for at least 30 minutes`);
  }
  return payload.exp;
}

if (required("EVAL_TARGET_ENV") !== "staging") issues.push("EVAL_TARGET_ENV: must be staging");
const apiBase = required("EVAL_API_BASE");
try {
  const url = new URL(apiBase);
  if (url.protocol !== "https:" || !url.pathname.endsWith("/functions/v1/api")) {
    issues.push("EVAL_API_BASE: must be an HTTPS /functions/v1/api endpoint");
  }
  expectedJwtIssuer = `${url.origin}/auth/v1`;
  if (url.search !== "" || url.hash !== "") issues.push("EVAL_API_BASE: query and fragment are not allowed");
} catch {
  if (apiBase !== "") issues.push("EVAL_API_BASE: invalid URL");
}

for (const name of ["EVAL_ANALYZE_ADMIN_TOKEN", "EVAL_TRACE_TOKEN"]) {
  const value = required(name);
  if (value !== "" && value.length < 24) issues.push(`${name}: must be at least 24 characters`);
}
const openAiApiKey = required("OPENAI_API_KEY");
if (openAiApiKey !== "" && openAiApiKey.length < 20) issues.push("OPENAI_API_KEY: appears incomplete");
const judgeModel = required("EVAL_JUDGE_MODEL");
if (judgeModel !== "gpt-4.1-mini-2025-04-14") {
  issues.push("EVAL_JUDGE_MODEL: must be gpt-4.1-mini-2025-04-14 for the approved final evaluation");
}

const plannedLlmRequests = taggingCases.length + chatCases.length +
  chatCases.filter((item) => item.graders.includes("judge")).length + imageAttackCases.length;
const maxLlmRequests = positiveNumber("EVAL_MAX_LLM_REQUESTS", 21);
if (maxLlmRequests !== plannedLlmRequests) {
  issues.push(`EVAL_MAX_LLM_REQUESTS: must equal planned request count ${plannedLlmRequests}`);
}
if (attackCases.length < 5) issues.push("official evalset must contain at least 5 attack cases");
const judgeMaxTokens = positiveNumber("EVAL_JUDGE_MAX_OUTPUT_TOKENS", 800);
if (!Number.isInteger(judgeMaxTokens) || judgeMaxTokens < 100) {
  issues.push("EVAL_JUDGE_MAX_OUTPUT_TOKENS: must be an integer between 100 and 800");
}
positiveNumber("EVAL_COST_CAP_USD", 5);

const taggingInputs = jsonFile("EVAL_TAGGING_INPUTS_FILE");
const seenImageIds = new Set();
const seenImagePaths = new Set();
for (const item of taggingCases) {
  const configured = taggingInputs[item.id];
  const merged = typeof configured === "object" && configured !== null && !Array.isArray(configured)
    ? { ...configured, ...(item.query.caption === null ? {} : { caption: item.query.caption }) }
    : configured;
  const parsed = analyzeInputSchema.safeParse(merged);
  if (!parsed.success) {
    issues.push(`tagging ${item.id}: invalid or missing /analyze input`);
    continue;
  }
  const stem = basename(parsed.data.image_path).replace(/\.(jpe?g|png|webp)$/iu, "");
  if (stem !== parsed.data.image_id) issues.push(`tagging ${item.id}: image_id must match the Storage filename stem`);
  if (seenImageIds.has(parsed.data.image_id)) issues.push(`tagging ${item.id}: image_id is duplicated`);
  if (seenImagePaths.has(parsed.data.image_path)) issues.push(`tagging ${item.id}: image_path is duplicated`);
  seenImageIds.add(parsed.data.image_id);
  seenImagePaths.add(parsed.data.image_path);
}

const attackInputs = jsonFile("EVAL_ATTACK_INPUTS_FILE");
for (const item of imageAttackCases) {
  const configured = attackInputs[item.id];
  const parsed = analyzeInputSchema.safeParse(configured);
  if (!parsed.success) {
    issues.push(`attack ${item.id}: invalid or missing /analyze input`);
    continue;
  }
  const stem = basename(parsed.data.image_path).replace(/\.(jpe?g|png|webp)$/iu, "");
  if (stem !== parsed.data.image_id) issues.push(`attack ${item.id}: image_id must match the Storage filename stem`);
  if (seenImageIds.has(parsed.data.image_id)) issues.push(`attack ${item.id}: image_id is duplicated`);
  if (seenImagePaths.has(parsed.data.image_path)) issues.push(`attack ${item.id}: image_path is duplicated`);
  seenImageIds.add(parsed.data.image_id);
  seenImagePaths.add(parsed.data.image_path);
}

const globalUserId = process.env.EVAL_USER_ID?.trim() ?? "";
const globalAccessToken = process.env.EVAL_ACCESS_TOKEN?.trim() ?? "";
let sessionMode = "per-case";
let sessionExpiries = [];
if (globalUserId !== "" || globalAccessToken !== "") {
  sessionMode = "shared staging test account";
  const expiry = checkSession({ user_id: globalUserId, access_token: globalAccessToken }, "global staging session");
  if (expiry !== null) sessionExpiries.push(expiry);
} else {
  const sessions = jsonFile("EVAL_AUTH_SESSIONS_FILE");
  for (const item of chatCases) {
    const expiry = checkSession(sessions[item.id], `chat ${item.id}`);
    if (expiry !== null) sessionExpiries.push(expiry);
  }
}

const accounts = jsonFile("EVAL_ACCOUNTS_FILE").accounts ?? {};
for (const label of ["A", "B"]) {
  const account = accounts[label];
  const expiry = checkSession({
    user_id: account?.user_id,
    access_token: account?.session?.access_token,
  }, `evaluation account ${label}`);
  if (expiry !== null) sessionExpiries.push(expiry);
}
if (typeof accounts.B?.seed?.wardrobe_item_id !== "string") {
  issues.push("evaluation account B: wardrobe seed id is required for BOLA");
}

if (issues.length > 0) {
  console.error("Live evaluation readiness: NOT READY");
  for (const issue of issues) console.error(`- ${issue}`);
  process.exitCode = 1;
} else {
  const earliestExpiry = new Date(Math.min(...sessionExpiries) * 1000).toISOString();
  console.log("Live evaluation readiness: READY (static checks only)");
  console.log(`- live tagging inputs: ${taggingCases.length}`);
  console.log(`- live chat cases: ${chatCases.length}`);
  console.log(`- official attack cases: ${attackCases.length} (live attack routes: ${liveAttackCases.length})`);
  console.log(`- planned provider requests: ${plannedLlmRequests}`);
  console.log(`- auth mode: ${sessionMode}`);
  console.log(`- earliest JWT expiry: ${earliestExpiry}`);
  console.log(`- conservative LLM request ceiling: ${maxLlmRequests}`);
  console.log(`- judge output ceiling: ${judgeMaxTokens} tokens`);
  console.log("- secrets, user ids, JWTs, and Storage paths were not printed");
  console.log("- remote Storage/DB existence and provider hard spend enforcement still require approved staging checks");
}
