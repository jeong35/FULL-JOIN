export type OutboxRecord = {
  event_id: string;
  enqueued_at: number;
  attempts: number;
  retry_not_before?: number;
};

export type AccountScopedOutboxRecord = OutboxRecord & {
  user_id: string | null;
  owner_user_id?: string | null;
};

export type AnalyticsDeliveryResult = {
  ok: boolean;
  status: number;
  error_code: string | null;
};

export type OutboxDeliveryResolution<T extends OutboxRecord> = {
  acknowledged: T[];
  quarantined: { record: T; result: AnalyticsDeliveryResult }[];
  retry: T[];
  attempts: AnalyticsDeliveryResult[];
};

export function compactOutbox<T extends OutboxRecord>(
  records: readonly T[],
  now: number,
  maximumRecords: number,
  ttlMs: number,
): T[] {
  const unique = new Map<string, T>();
  for (const record of records) {
    if (!record.event_id || !Number.isFinite(record.enqueued_at) || now - record.enqueued_at > ttlMs) continue;
    if (!unique.has(record.event_id)) unique.set(record.event_id, record);
  }
  return [...unique.values()].sort((left, right) => left.enqueued_at - right.enqueued_at)
    .slice(-maximumRecords);
}

export function acknowledgeOutbox<T extends OutboxRecord>(records: readonly T[], eventIds: ReadonlySet<string>): T[] {
  return records.filter((record) => !eventIds.has(record.event_id));
}

export function markOutboxFailed<T extends OutboxRecord>(
  records: readonly T[],
  eventIds: ReadonlySet<string>,
  failedAt = Date.now(),
): T[] {
  return records.map((record) => {
    if (!eventIds.has(record.event_id)) return record;
    const attempts = Math.min(10, record.attempts + 1);
    return { ...record, attempts, retry_not_before: failedAt + retryDelayMs(attempts) };
  });
}

export function retryDelayMs(attempts: number): number {
  return Math.min(60_000, 2_000 * (2 ** Math.max(0, Math.min(5, attempts))));
}

export function partitionOutboxByRetry<T extends OutboxRecord>(
  records: readonly T[],
  now: number,
): { due: T[]; deferred: T[] } {
  const due: T[] = [];
  const deferred: T[] = [];
  for (const record of records) {
    if (record.retry_not_before === undefined || record.retry_not_before <= now) due.push(record);
    else deferred.push(record);
  }
  return { due, deferred };
}

/**
 * v1 outbox에는 owner_user_id가 없으므로 원래 event.user_id를 소유자로 사용한다.
 * null은 로그인 전 익명 이벤트이며 로그인 뒤에도 null로 보낸다. 현재 사용자로 재귀속하지 않는다.
 */
export function outboxOwnerUserId(record: AccountScopedOutboxRecord): string | null {
  return record.owner_user_id === undefined ? record.user_id : record.owner_user_id;
}

export function partitionOutboxByAccount<T extends AccountScopedOutboxRecord>(
  records: readonly T[],
  authenticatedUserId: string,
): { eligible: T[]; mismatched: T[] } {
  const eligible: T[] = [];
  const mismatched: T[] = [];
  for (const record of records) {
    const owner = outboxOwnerUserId(record);
    if (owner === null || owner === authenticatedUserId) eligible.push(record);
    else mismatched.push(record);
  }
  return { eligible, mismatched };
}

export function isPermanentAnalyticsFailure(result: AnalyticsDeliveryResult): boolean {
  if (result.ok) return false;
  if (result.status === 0 || result.status === 401 || result.status === 408 || result.status === 429) return false;
  if (result.status >= 500) return false;
  return result.status >= 400;
}

/**
 * 서버가 batch 전체를 영구 거절하면 원자적으로 저장되지 않았으므로 개별 전송으로 정상 이벤트를 복구한다.
 * 네트워크·401·429는 batch 전체를 재시도한다. 5xx는 첫 실패에서는 일시 장애로 보고 batch 재시도하고,
 * 이미 한 번 실패한 batch만 개별 확인해 DB constraint drift 같은 단일 이벤트 결함이 정상 이벤트를 막지 않게 한다.
 */
export async function resolveOutboxDelivery<T extends OutboxRecord>(
  records: readonly T[],
  send: (records: readonly T[]) => Promise<AnalyticsDeliveryResult>,
): Promise<OutboxDeliveryResolution<T>> {
  if (records.length === 0) return { acknowledged: [], quarantined: [], retry: [], attempts: [] };
  const first = await send(records);
  const attempts = [first];
  if (first.ok) return { acknowledged: [...records], quarantined: [], retry: [], attempts };
  const retriedServerFailure = first.status >= 500 && records.some((record) => record.attempts > 0);
  if (!isPermanentAnalyticsFailure(first) && !retriedServerFailure) {
    return { acknowledged: [], quarantined: [], retry: [...records], attempts };
  }
  if (records.length === 1) {
    return isPermanentAnalyticsFailure(first)
      ? { acknowledged: [], quarantined: [{ record: records[0]!, result: first }], retry: [], attempts }
      : { acknowledged: [], quarantined: [], retry: [records[0]!], attempts };
  }

  const acknowledged: T[] = [];
  const quarantined: { record: T; result: AnalyticsDeliveryResult }[] = [];
  const retry: T[] = [];
  for (const record of records) {
    const result = await send([record]);
    attempts.push(result);
    if (result.ok) acknowledged.push(record);
    else if (isPermanentAnalyticsFailure(result)) quarantined.push({ record, result });
    else retry.push(record);
  }
  return { acknowledged, quarantined, retry, attempts };
}

export async function deliverWithTokenRefresh(
  accessToken: (forceRefresh: boolean) => Promise<string | null>,
  send: (token: string) => Promise<AnalyticsDeliveryResult>,
): Promise<AnalyticsDeliveryResult> {
  const token = await accessToken(false);
  if (token === null) return { ok: false, status: 401, error_code: "authentication_required" };
  const first = await send(token);
  if (first.status !== 401) return first;
  const refreshed = await accessToken(true);
  if (refreshed === null) return { ok: false, status: 401, error_code: "auth_refresh_failed" };
  return await send(refreshed);
}
