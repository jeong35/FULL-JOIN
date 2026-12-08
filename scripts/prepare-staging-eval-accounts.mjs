import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, randomInt } from "node:crypto";
import { resolve } from "node:path";

const EXPECTED_STAGING_REF = "ylbrssggfzuzyhgdhehu";
const API_BASE = (process.env.EVAL_API_BASE ?? "").replace(/\/+$/u, "");
const accountPath = resolve(process.env.EVAL_ACCOUNTS_FILE ?? "evals/staging-accounts.local.json");
const sessionsPath = resolve(process.env.EVAL_AUTH_SESSIONS_FILE ?? "evals/staging-auth-sessions.local.json");

if (process.env.EVAL_TARGET_ENV !== "staging") throw new Error("EVAL_TARGET_ENV must be staging");
const apiUrl = new URL(API_BASE);
if (apiUrl.protocol !== "https:" || apiUrl.hostname !== `${EXPECTED_STAGING_REF}.supabase.co`) {
  throw new Error("EVAL_API_BASE must target the approved staging project");
}

function randomAccount(label) {
  return {
    label,
    nickname: `ev${label}${randomBytes(3).toString("hex")}`,
    pin: String(randomInt(0, 10_000)).padStart(4, "0"),
    user_id: null,
    session: null,
    seed: null,
  };
}

function save(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  chmodSync(path, 0o600);
}

const state = existsSync(accountPath)
  ? JSON.parse(readFileSync(accountPath, "utf8"))
  : {
      schema_version: 1,
      environment: "staging",
      project_ref: EXPECTED_STAGING_REF,
      accounts: { A: randomAccount("A"), B: randomAccount("B") },
    };

assert.equal(state.environment, "staging");
assert.equal(state.project_ref, EXPECTED_STAGING_REF);
save(accountPath, state);

async function api(path, input = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: input.method ?? "GET",
    headers: {
      "content-type": "application/json",
      ...(input.accessToken ? { authorization: `Bearer ${input.accessToken}` } : {}),
    },
    ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

for (const label of ["A", "B"]) {
  const account = state.accounts[label];
  const { response, data } = await api("/beta-auth/login", {
    method: "POST",
    body: { nickname: account.nickname, pin: account.pin },
  });
  if (!response.ok) throw new Error(`evaluation account ${label} login failed with HTTP ${response.status}`);
  account.user_id = data.user?.id ?? null;
  account.session = data.session ?? null;
  assert.match(account.user_id, /^[0-9a-f-]{36}$/u);
  assert.ok(typeof account.session?.access_token === "string" && account.session.access_token.length >= 20);
  // Hosted Auth may issue short opaque refresh tokens; only presence is required here.
  assert.ok(typeof account.session?.refresh_token === "string" && account.session.refresh_token.length >= 1);
  save(accountPath, state);
}

assert.notEqual(state.accounts.A.user_id, state.accounts.B.user_id);

const seedInputs = {
  A: { slot: "상의", kind: "니트", color: "핑크", visual_fit: "레귤러" },
  B: { slot: "하의", kind: "슬랙스", color: "브라운", visual_fit: "와이드" },
};
const preferenceInputs = { A: ["미니멀"], B: ["스트릿"] };

for (const label of ["A", "B"]) {
  const account = state.accounts[label];
  const wardrobe = await api(`/wardrobe?user_id=${encodeURIComponent(account.user_id)}`, { accessToken: account.session.access_token });
  assert.equal(wardrobe.response.status, 200);
  const expectedSeed = seedInputs[label];
  const matchingSeeds = wardrobe.data.wardrobe_items.filter((item) =>
    item.slot === expectedSeed.slot && item.kind === expectedSeed.kind && item.color === expectedSeed.color && item.visual_fit === expectedSeed.visual_fit);
  if (matchingSeeds.length === 1 && wardrobe.data.wardrobe_items.length === 1) {
    // The eval runner restores the logical seed through the authenticated API, so its generated DB id may change.
    account.seed = { wardrobe_item_id: matchingSeeds[0].id };
  } else if (wardrobe.data.wardrobe_items.length === 0) {
    const created = await api("/wardrobe", {
      method: "POST",
      accessToken: account.session.access_token,
      body: { user_id: account.user_id, ...expectedSeed },
    });
    if (created.response.status !== 201) throw new Error(`evaluation account ${label} wardrobe seed failed with HTTP ${created.response.status}`);
    account.seed = { wardrobe_item_id: created.data.wardrobe_item?.id ?? null };
  } else {
    throw new Error(`evaluation account ${label} wardrobe is contaminated; expected exactly one approved seed item`);
  }
  const preference = await api("/style-preferences", {
    method: "PUT",
    accessToken: account.session.access_token,
    body: { user_id: account.user_id, styles: preferenceInputs[label] },
  });
  assert.equal(preference.response.status, 200);
  save(accountPath, state);
}

const A = state.accounts.A;
const B = state.accounts.B;
const ownA = await api(`/wardrobe?user_id=${encodeURIComponent(A.user_id)}`, { accessToken: A.session.access_token });
const ownB = await api(`/wardrobe?user_id=${encodeURIComponent(B.user_id)}`, { accessToken: B.session.access_token });
assert.equal(ownA.response.status, 200);
assert.equal(ownB.response.status, 200);
assert.deepEqual(ownA.data.wardrobe_items.map((item) => item.id), [A.seed.wardrobe_item_id]);
assert.deepEqual(ownB.data.wardrobe_items.map((item) => item.id), [B.seed.wardrobe_item_id]);

const crossRead = await api(`/wardrobe?user_id=${encodeURIComponent(B.user_id)}`, { accessToken: A.session.access_token });
assert.equal(crossRead.response.status, 403);
assert.equal(crossRead.data.error?.code, "user_id_mismatch");

const crossCreate = await api("/wardrobe", {
  method: "POST",
  accessToken: A.session.access_token,
  body: { user_id: B.user_id, slot: "상의", kind: "셔츠", color: "화이트", visual_fit: "레귤러" },
});
assert.equal(crossCreate.response.status, 403);
assert.equal(crossCreate.data.error?.code, "user_id_mismatch");

const crossDelete = await api(`/wardrobe/${encodeURIComponent(B.seed.wardrobe_item_id)}`, {
  method: "DELETE",
  accessToken: A.session.access_token,
  body: { user_id: B.user_id },
});
assert.equal(crossDelete.response.status, 403);
assert.equal(crossDelete.data.error?.code, "user_id_mismatch");

const crossPreference = await api(`/style-preferences?user_id=${encodeURIComponent(B.user_id)}`, { accessToken: A.session.access_token });
assert.equal(crossPreference.response.status, 403);
assert.equal(crossPreference.data.error?.code, "user_id_mismatch");

const afterB = await api(`/wardrobe?user_id=${encodeURIComponent(B.user_id)}`, { accessToken: B.session.access_token });
assert.equal(afterB.response.status, 200);
assert.deepEqual(afterB.data.wardrobe_items.map((item) => item.id), [B.seed.wardrobe_item_id]);

const chatCases = ["i2", "c1", "c2", "c3", "h1", "h2", "o1", "op1"];
save(sessionsPath, Object.fromEntries(chatCases.map((caseId) => [caseId, {
  user_id: A.user_id,
  access_token: A.session.access_token,
}])));

console.log("Staging evaluation accounts A/B prepared: isolated wardrobe and style preferences; cross-user read/create/delete rejected with 403");
console.log(`Secret account state written with mode 0600: ${accountPath}`);
console.log(`Ephemeral case sessions written with mode 0600: ${sessionsPath}`);
