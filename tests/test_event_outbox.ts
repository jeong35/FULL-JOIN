import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  acknowledgeOutbox,
  compactOutbox,
  deliverWithTokenRefresh,
  partitionOutboxByAccount,
  partitionOutboxByRetry,
  markOutboxFailed,
  resolveOutboxDelivery,
  retryDelayMs,
  type OutboxRecord,
} from "../mobile/src/data/eventOutboxCore.ts";

const now = Date.parse("2026-11-25T00:00:00.000Z");
const record = (id: string, ageMs = 0, attempts = 0): OutboxRecord & { payload: string } => (
  { event_id: id, enqueued_at: now - ageMs, attempts, payload: id }
);

describe("analytics event outbox", () => {
  it("keeps a bounded, TTL-limited, deduplicated persistent queue", () => {
    const result = compactOutbox([
      record("event-a"), record("event-a", 10), record("expired", 8 * 24 * 60 * 60 * 1_000),
      record("event-b", 20), record("event-c", 30),
    ], now, 2, 7 * 24 * 60 * 60 * 1_000);
    assert.deepEqual(result.map((item) => item.event_id), ["event-b", "event-a"]);
  });

  it("removes only acknowledged events and retries only failed events", () => {
    const queue = [record("event-a"), record("event-b")];
    assert.deepEqual(acknowledgeOutbox(queue, new Set(["event-a"])).map((item) => item.event_id), ["event-b"]);
    const failed = markOutboxFailed(queue, new Set(["event-b"]), now);
    assert.equal(failed[0]?.attempts, 0);
    assert.equal(failed[1]?.attempts, 1);
    assert.equal(failed[1]?.retry_not_before, now + retryDelayMs(1));
  });

  it("uses capped exponential backoff", () => {
    assert.equal(retryDelayMs(0), 2_000);
    assert.equal(retryDelayMs(3), 16_000);
    assert.equal(retryDelayMs(10), 60_000);
  });

  it("lets new events pass while a transient failure is in backoff", () => {
    const records = [
      { ...record("deferred", 0, 1), retry_not_before: now + 4_000 },
      record("new-event"),
    ];
    const result = partitionOutboxByRetry(records, now);
    assert.deepEqual(result.due.map((item) => item.event_id), ["new-event"]);
    assert.deepEqual(result.deferred.map((item) => item.event_id), ["deferred"]);
  });

  it("keeps legacy events scoped to their original account without blocking the current account", () => {
    const records = [
      { ...record("old-user"), user_id: "USER-A" },
      { ...record("anonymous", 0), user_id: null },
      { ...record("current-user", 0), user_id: "USER-B", owner_user_id: "USER-B" },
    ];
    const forUserB = partitionOutboxByAccount(records, "USER-B");
    assert.deepEqual(forUserB.eligible.map((item) => item.event_id), ["anonymous", "current-user"]);
    assert.deepEqual(forUserB.mismatched.map((item) => item.event_id), ["old-user"]);

    const forUserA = partitionOutboxByAccount(records, "USER-A");
    assert.deepEqual(forUserA.eligible.map((item) => item.event_id), ["old-user", "anonymous"]);
    assert.deepEqual(forUserA.mismatched.map((item) => item.event_id), ["current-user"]);
  });

  it("isolates only the invalid event after a permanent mixed-batch rejection", async () => {
    const records = [record("valid"), record("invalid")];
    const calls: string[][] = [];
    const result = await resolveOutboxDelivery(records, async (batch) => {
      calls.push(batch.map((item) => item.event_id));
      const invalid = batch.some((item) => item.event_id === "invalid");
      return invalid
        ? { ok: false, status: 400, error_code: "invalid_request" }
        : { ok: true, status: 200, error_code: null };
    });
    assert.deepEqual(calls, [["valid", "invalid"], ["valid"], ["invalid"]]);
    assert.deepEqual(result.acknowledged.map((item) => item.event_id), ["valid"]);
    assert.deepEqual(result.quarantined.map((item) => item.record.event_id), ["invalid"]);
    assert.deepEqual(result.retry, []);
  });

  it("isolates a permanent 403 without changing the original client event id", async () => {
    const original = record("event-from-another-account");
    const result = await resolveOutboxDelivery([original], async () => (
      { ok: false, status: 403, error_code: "user_id_mismatch" }
    ));
    assert.deepEqual(result.quarantined.map((item) => item.record.event_id), [original.event_id]);
    assert.equal(result.quarantined[0]?.record, original);
    assert.deepEqual(result.retry, []);
  });

  it("retries a transient batch without multiplying requests or dropping events", async () => {
    const records = [record("event-a"), record("event-b")];
    let calls = 0;
    const result = await resolveOutboxDelivery(records, async () => {
      calls += 1;
      return { ok: false, status: 503, error_code: "internal_error" };
    });
    assert.equal(calls, 1);
    assert.deepEqual(result.retry.map((item) => item.event_id), ["event-a", "event-b"]);
    assert.deepEqual(result.acknowledged, []);
    assert.deepEqual(result.quarantined, []);
  });

  it("salvages valid events when a retried 5xx batch contains one persistently invalid event", async () => {
    const records = [record("valid", 0, 1), record("invalid", 0, 1)];
    const calls: string[][] = [];
    const result = await resolveOutboxDelivery(records, async (batch) => {
      calls.push(batch.map((item) => item.event_id));
      return batch.some((item) => item.event_id === "invalid")
        ? { ok: false, status: 500, error_code: "internal_error" }
        : { ok: true, status: 200, error_code: null };
    });
    assert.deepEqual(calls, [["valid", "invalid"], ["valid"], ["invalid"]]);
    assert.deepEqual(result.acknowledged.map((item) => item.event_id), ["valid"]);
    assert.deepEqual(result.retry.map((item) => item.event_id), ["invalid"]);
    assert.deepEqual(result.quarantined, []);
  });

  it("keeps a single repeated 5xx event pending instead of quarantining a transient server failure", async () => {
    const result = await resolveOutboxDelivery([record("event-a", 0, 3)], async () => (
      { ok: false, status: 500, error_code: "internal_error" }
    ));
    assert.deepEqual(result.retry.map((item) => item.event_id), ["event-a"]);
    assert.deepEqual(result.quarantined, []);
  });

  it("delivers the same pending client event after a DB constraint repair", async () => {
    const original = record("v2-event", 0, 1);
    const failed = await resolveOutboxDelivery([original], async () => (
      { ok: false, status: 500, error_code: "internal_error" }
    ));
    assert.equal(failed.retry[0]?.event_id, original.event_id);

    const repaired = await resolveOutboxDelivery(failed.retry, async (records) => (
      records[0]?.event_id === original.event_id
        ? { ok: true, status: 200, error_code: null }
        : { ok: false, status: 400, error_code: "invalid_request" }
    ));
    assert.deepEqual(repaired.acknowledged.map((item) => item.event_id), [original.event_id]);
    assert.deepEqual(repaired.quarantined, []);
    assert.deepEqual(repaired.retry, []);
  });

  it("refreshes an expired access token once before retrying delivery", async () => {
    const tokenCalls: boolean[] = [];
    const sentTokens: string[] = [];
    const result = await deliverWithTokenRefresh(
      async (forceRefresh) => {
        tokenCalls.push(forceRefresh);
        return forceRefresh ? "fresh-token" : "expired-token";
      },
      async (token) => {
        sentTokens.push(token);
        return token === "fresh-token"
          ? { ok: true, status: 200, error_code: null }
          : { ok: false, status: 401, error_code: "authentication_required" };
      },
    );
    assert.deepEqual(tokenCalls, [false, true]);
    assert.deepEqual(sentTokens, ["expired-token", "fresh-token"]);
    assert.equal(result.ok, true);
  });

  it("does not retry forever when refresh is unavailable", async () => {
    let sends = 0;
    const result = await deliverWithTokenRefresh(
      async (forceRefresh) => forceRefresh ? null : "expired-token",
      async () => {
        sends += 1;
        return { ok: false, status: 401, error_code: "authentication_required" };
      },
    );
    assert.equal(sends, 1);
    assert.deepEqual(result, { ok: false, status: 401, error_code: "auth_refresh_failed" });
  });
});
