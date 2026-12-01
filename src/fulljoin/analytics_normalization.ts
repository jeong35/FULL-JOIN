export type UserCohort = "participant" | "team" | "synthetic" | "unclassified";

export type AnalyticsEventRow = {
  received_at: string;
  client_ts: string | null;
  device_id: string;
  session_id: string;
  platform: string | null;
  user_id: string | null;
  name: string;
  props: Record<string, unknown>;
  user_cohort?: UserCohort;
};

export type NormalizedAnalyticsEvent = AnalyticsEventRow & {
  effective_at: number;
  clock_source: "client_ts" | "received_at";
  source_index: number;
};

const CLIENT_CLOCK_TOLERANCE_MS = 24 * 60 * 60 * 1_000;

function parseTimestamp(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringProp(event: AnalyticsEventRow, key: string): string | null {
  const value = event.props[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function normalizeAnalyticsEvents(events: readonly AnalyticsEventRow[]): NormalizedAnalyticsEvent[] {
  const seenClientIds = new Set<string>();
  const seenFallback = new Set<string>();
  const unique: AnalyticsEventRow[] = [];
  for (const event of events) {
    const clientId = stringProp(event, "client_event_id");
    if (clientId !== null) {
      if (seenClientIds.has(clientId)) continue;
      seenClientIds.add(clientId);
    } else {
      const signature = [event.device_id, event.session_id, event.user_id ?? "", event.name,
        event.client_ts ?? "", event.received_at, JSON.stringify(event.props)].join("\u0000");
      if (seenFallback.has(signature)) continue;
      seenFallback.add(signature);
    }
    unique.push(event);
  }
  return unique.flatMap((event, sourceIndex) => {
    const received = parseTimestamp(event.received_at);
    if (received === null) return [];
    const client = parseTimestamp(event.client_ts);
    const validClient = client !== null && Math.abs(client - received) <= CLIENT_CLOCK_TOLERANCE_MS;
    return [{
      ...event,
      effective_at: validClient ? client : received,
      clock_source: validClient ? "client_ts" as const : "received_at" as const,
      source_index: sourceIndex,
    }];
  }).sort((left, right) => left.effective_at - right.effective_at ||
    Date.parse(left.received_at) - Date.parse(right.received_at) ||
    left.name.localeCompare(right.name) || left.source_index - right.source_index);
}
