import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

const EXPECTED_PROJECT_REF = "ylbrssggfzuzyhgdhehu";
const args = process.argv.slice(2);
const value = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

if (args.includes("--help") || args.includes("-h")) {
  console.log(`Usage:
  npm run operational:chat:staging -- --question "<직접 정한 질문>" [--style-image IMG-050] [--ensure-heart]

The command logs in as existing Staging evaluation account A, sends no synthetic
headers, prints the exact question/response and x-request-id, and never targets
Production. --ensure-heart temporarily saves the style image and restores the
original heart state after the request.`);
  process.exit(0);
}

if (process.env.EVAL_TARGET_ENV !== "staging") {
  throw new Error("EVAL_TARGET_ENV must be staging");
}
const apiBase = (process.env.EVAL_API_BASE ?? "").replace(/\/+$/u, "");
const apiUrl = new URL(apiBase);
if (apiUrl.protocol !== "https:" ||
    apiUrl.hostname !== `${EXPECTED_PROJECT_REF}.supabase.co` ||
    apiUrl.pathname !== "/functions/v1/api") {
  throw new Error("EVAL_API_BASE must target the approved full-join-staging API");
}

const question = value("--question")?.trim() ?? "";
if (question === "") throw new Error("--question is required; the script never chooses a question for you");
const styleImageId = value("--style-image")?.trim() || "IMG-050";
if (!/^IMG-[0-9]{3,}$/u.test(styleImageId)) throw new Error("--style-image must be an IMG-* id");
const ensureHeart = args.includes("--ensure-heart");

const accountPath = resolve(process.env.EVAL_ACCOUNTS_FILE ?? "evals/staging-accounts.local.json");
if (!existsSync(accountPath)) throw new Error("Staging evaluation account file is missing");
const accountState = JSON.parse(readFileSync(accountPath, "utf8"));
if (accountState.project_ref !== EXPECTED_PROJECT_REF || accountState.environment !== "staging") {
  throw new Error("evaluation account file is not for the approved Staging project");
}
const account = accountState.accounts?.A;
if (typeof account?.nickname !== "string" || typeof account?.pin !== "string") {
  throw new Error("Staging evaluation account A credentials are incomplete");
}

async function request(path, input = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    method: input.method ?? "GET",
    headers: {
      "content-type": "application/json",
      ...(input.accessToken ? { authorization: `Bearer ${input.accessToken}` } : {}),
    },
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    signal: AbortSignal.timeout(input.timeoutMs ?? 30_000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

const login = await request("/beta-auth/login", {
  method: "POST",
  body: { nickname: account.nickname, pin: account.pin },
});
if (!login.response.ok) throw new Error(`Staging account A login failed with HTTP ${login.response.status}`);
const userId = login.body.user?.id;
const accessToken = login.body.session?.access_token;
if (typeof userId !== "string" || typeof accessToken !== "string") {
  throw new Error("Staging login did not return a valid authenticated session");
}
const jwtPayload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8"));
if (jwtPayload.sub !== userId || jwtPayload.iss !== `https://${EXPECTED_PROJECT_REF}.supabase.co/auth/v1`) {
  throw new Error("Staging JWT claims do not match account A or the approved project");
}

const archive = await request(`/archive?user_id=${encodeURIComponent(userId)}`, { accessToken });
if (!archive.response.ok || !Array.isArray(archive.body.style_images)) {
  throw new Error("Could not snapshot account A heart state");
}
const wasHearted = archive.body.style_images.some((image) => image.id === styleImageId);
if (!wasHearted && !ensureHeart) {
  throw new Error(`${styleImageId} is not saved by account A; rerun with --ensure-heart for a temporary normal app setup`);
}

let addedHeart = false;
try {
  if (!wasHearted) {
    const heart = await request(`/style-images/${encodeURIComponent(styleImageId)}/heart`, {
      method: "POST",
      accessToken,
      body: { user_id: userId },
    });
    if (!heart.response.ok) throw new Error(`temporary heart setup failed with HTTP ${heart.response.status}`);
    addedHeart = true;
  }

  const requestId = randomUUID();
  const chat = await request("/chat", {
    method: "POST",
    accessToken,
    timeoutMs: 60_000,
    body: {
      user_id: userId,
      request_id: requestId,
      style_image_id: styleImageId,
      message: question,
    },
  });
  const headerRequestId = chat.response.headers.get("x-request-id");
  console.log(JSON.stringify({
    target: {
      environment: "staging",
      project_ref: EXPECTED_PROJECT_REF,
      endpoint: "/functions/v1/api/chat",
      account: "A",
    },
    request: {
      style_image_id: styleImageId,
      message: question,
      request_id: requestId,
      headers: {
        authorization: "Bearer [REDACTED]",
        "content-type": "application/json",
        synthetic_headers_sent: false,
      },
    },
    response: {
      http_status: chat.response.status,
      x_request_id: headerRequestId,
      request_id_matches: headerRequestId === requestId,
      body: chat.body,
    },
    trace_expectation: {
      source: "operational",
      reason: "x-trace-source, x-trace-token, x-eval-case-id were not sent",
    },
  }, null, 2));
} finally {
  if (addedHeart) {
    const cleanup = await request(`/style-images/${encodeURIComponent(styleImageId)}/heart`, {
      method: "DELETE",
      accessToken,
      body: { user_id: userId },
    });
    if (!cleanup.response.ok) throw new Error(`temporary heart cleanup failed with HTTP ${cleanup.response.status}`);
  }
}
