import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  betaSessionResponseSchema,
  betaLimitSetting,
  betaSignupEnabled,
  createInternalBetaCredentials,
} from "../src/fulljoin/beta_auth.ts";
import {
  BetaSignupDisabledError,
  InvalidBetaCredentialsError,
  resolveBetaAccount,
} from "../src/fulljoin/beta_signup.ts";

assert.equal(betaSignupEnabled(undefined), false);
assert.equal(betaSignupEnabled("false"), false);
assert.equal(betaSignupEnabled(" TRUE "), true);
assert.equal(betaLimitSetting(undefined, 300, { min: 1, max: 1000 }), 300);
assert.equal(betaLimitSetting(" 100 ", 300, { min: 1, max: 1000 }), 100);
assert.equal(betaLimitSetting("0", 300, { min: 1, max: 1000 }), 300);
assert.equal(betaLimitSetting("not-a-number", 300, { min: 1, max: 1000 }), 300);
const firstCredentials = createInternalBetaCredentials();
const secondCredentials = createInternalBetaCredentials();
assert.match(firstCredentials.email, /^beta-[0-9a-f-]{36}@accounts\.odit\.invalid$/u);
assert.match(firstCredentials.password, /^[0-9a-f]{72}$/u);
assert.notEqual(firstCredentials.password, secondCredentials.password);

function dependencies(overrides = {}) {
  const calls = { create: 0, provision: 0, remove: 0, verify: 0, find: 0 };
  const account = { auth_user_id: "11111111-1111-4111-8111-111111111111", nickname: "시연계정" };
  return {
    calls,
    account,
    value: {
      findByNickname: async () => { calls.find += 1; return account; },
      verifyPin: async () => { calls.verify += 1; return account; },
      createAuthUser: async () => { calls.create += 1; return account.auth_user_id; },
      provision: async () => { calls.provision += 1; },
      deleteAuthUser: async () => { calls.remove += 1; },
      ...overrides,
    },
  };
}

{
  const fixture = dependencies();
  const result = await resolveBetaAccount({ signupEnabled: true, dependencies: fixture.value });
  assert.equal(result.accountCreated, false);
  assert.deepEqual(fixture.calls, { create: 0, provision: 0, remove: 0, verify: 1, find: 1 });
}

{
  const fixture = dependencies({ verifyPin: async () => null });
  await assert.rejects(
    resolveBetaAccount({ signupEnabled: true, dependencies: fixture.value }),
    InvalidBetaCredentialsError,
  );
  assert.equal(fixture.calls.create, 0, "wrong PIN for an existing nickname must never create an account");
}

{
  let verifyCalls = 0;
  const fixture = dependencies({
    findByNickname: async () => null,
    verifyPin: async () => { verifyCalls += 1; return null; },
  });
  await assert.rejects(
    resolveBetaAccount({ signupEnabled: false, dependencies: fixture.value }),
    BetaSignupDisabledError,
  );
  assert.equal(verifyCalls, 1, "disabled signup keeps the unknown-account bcrypt timing path");
  assert.equal(fixture.calls.create, 0);
}

{
  const fixture = dependencies({ findByNickname: async () => { throw new Error("db_unavailable"); } });
  await assert.rejects(resolveBetaAccount({ signupEnabled: true, dependencies: fixture.value }), /db_unavailable/u);
  assert.equal(fixture.calls.create, 0, "lookup failures must fail closed before account creation");
}

{
  let findCalls = 0;
  const fixture = dependencies({
    findByNickname: async () => { findCalls += 1; return findCalls === 1 ? null : dependencies().account; },
  });
  const result = await resolveBetaAccount({ signupEnabled: true, dependencies: fixture.value });
  assert.equal(result.accountCreated, true);
  assert.equal(fixture.calls.create, 1);
  assert.equal(fixture.calls.provision, 1);
  assert.equal(fixture.calls.remove, 0);
}

{
  let findCalls = 0;
  const winner = dependencies().account;
  const duplicate = Object.assign(new Error("duplicate nickname"), { code: "23505" });
  const fixture = dependencies({
    findByNickname: async () => { findCalls += 1; return findCalls === 1 ? null : winner; },
    provision: async () => { throw duplicate; },
    verifyPin: async () => winner,
  });
  const result = await resolveBetaAccount({ signupEnabled: true, dependencies: fixture.value });
  assert.equal(result.accountCreated, false);
  assert.equal(fixture.calls.remove, 1, "losing concurrent Auth user is deleted");
  assert.equal(result.account.auth_user_id, winner.auth_user_id);
}

{
  const fixture = dependencies({
    findByNickname: async () => null,
    provision: async () => { throw new Error("rpc_failed"); },
  });
  await assert.rejects(resolveBetaAccount({ signupEnabled: true, dependencies: fixture.value }), /rpc_failed/u);
  assert.equal(fixture.calls.remove, 1, "partial Auth creation is cleaned up when provisioning fails");
}

assert.equal(betaSessionResponseSchema.safeParse({
  user: { id: "11111111-1111-4111-8111-111111111111", nickname: "시연계정" },
  session: { access_token: "a".repeat(20), refresh_token: "r".repeat(20), expires_at: 1 },
  returning: false,
  account_created: true,
  styles: [],
}).success, true);

const api = await readFile(new URL("../supabase/functions/api/index.ts", import.meta.url), "utf8");
assert.match(api, /BETA_SIGNUP_ENABLED/u);
assert.match(api, /network_signup/u);
assert.match(api, /BETA_AUTH_NETWORK_LIMIT/u);
assert.match(api, /BETA_SIGNUP_NETWORK_LIMIT/u);
assert.match(api, /BETA_SIGNUP_TOTAL_LIMIT/u);
assert.match(api, /BETA_AUTH_NETWORK_LIMIT"\), 300/u);
assert.match(api, /BETA_SIGNUP_NETWORK_LIMIT"\), 100/u);
assert.match(api, /BETA_SIGNUP_TOTAL_LIMIT"\), 200/u);
assert.match(api, /cf-connecting-ip/u);
assert.doesNotMatch(api, /request\.headers\.get\("x-forwarded-for"\)/u);
assert.match(api, /app_metadata: \{ account_type: "private_beta" \}/u);
assert.doesNotMatch(api, /console\.(?:log|error)\([^\n]*(?:input\.data\.pin|credentials\.password|session\.refresh_token)/u);

const migration = await readFile(
  new URL("../supabase/migrations/20261128061020_demo_beta_auto_signup.sql", import.meta.url),
  "utf8",
);
assert.match(migration, /create table public\.beta_auth_rate_limits/u);
assert.match(migration, /primary key \(scope, key_hash\)/u);
assert.match(migration, /for update/u);
assert.match(migration, /revoke all on table public\.beta_auth_rate_limits from public, anon, authenticated/u);
assert.match(migration, /grant execute on function public\.consume_beta_auth_rate_limit/u);
assert.match(migration, /create table public\.beta_auto_signup_accounts/u);
assert.match(migration, /for update/u);
assert.match(migration, /provision_beta_signup_account/u);
assert.match(migration, /beta_signup_capacity_reached/u);

console.log("Demo beta auto-signup checks passed: existing-account safety, disabled mode, cleanup, race recovery, response contract, and persistent throttling.");
