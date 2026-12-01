// 사용 기록(이벤트). 사람들이 어느 화면에서 멈추는지(이탈 지점)와 최종 목표(활성화·도달·재방문)를 재려고
// 서버 /events로 보낸다(docs/EVENTS.md). 닉네임·숫자는 보내지 않는다 — 사용자 ID(닉네임·숫자의 해시)와
// 이 브라우저가 만든 무작위 기기 ID만 보낸다. 보내기에 실패해도 앱 사용은 막지 않고 조용히 버린다.
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { accessTokenForRequest, API_URL } from './api';
import {
  acknowledgeOutbox,
  compactOutbox,
  deliverWithTokenRefresh,
  markOutboxFailed,
  partitionOutboxByAccount,
  partitionOutboxByRetry,
  resolveOutboxDelivery,
  type AnalyticsDeliveryResult,
  type AccountScopedOutboxRecord,
} from './eventOutboxCore';
import { getSession } from './session';

// 서버 src/fulljoin/events.ts의 EVENT_NAMES와 같아야 한다(scripts/check-events.mjs가 확인).
export const EVENT_NAMES = [
  'app_open',
  'app_background',
  'screen_view',
  'screen_leave',
  'tab_click',
  'back_click',
  'error_shown',
  'intro_prev',
  'login_nickname_start',
  'login_pin_start',
  'login_submit',
  'login_validation_failed',
  'login_failed',
  'taste_select',
  'taste_deselect',
  'taste_limit_reached',
  'taste_save_failed',
  'wardrobe_slot_select',
  'wardrobe_kind_select',
  'wardrobe_color_select',
  'wardrobe_fit_select',
  'wardrobe_add_submit',
  'wardrobe_add_failed',
  'wardrobe_milestone',
  'wardrobe_edit_start',
  'wardrobe_delete_select',
  'wardrobe_delete_done',
  'wardrobe_delete_failed',
  'feed_load_done',
  'feed_load_failed',
  'feed_scroll',
  'feed_card_impression',
  'feed_search',
  'feed_filter_apply',
  'feed_filter_clear',
  'photo_save_done',
  'photo_save_failed',
  'style_detail_item_view',
  'comparison_done',
  'comparison_failed',
  'comparison_empty_wardrobe',
  'comparison_reopened',
  'result_scroll',
  'gap_item_impression',
  'outfit_section_view',
  'outfit_view',
  'wardrobe_return_click',
  'archive_image_open',
  'archive_filter_apply',
  'archive_filter_clear',
  'archive_zero_result',
  'chat_picker_open',
  'chat_image_select',
  'chat_input_start',
  'chat_response_done',
  'chat_response_failed',
  'chat_no_saved',
  'chat_go_feed_click',
  'taste_edit_start',
  'tutorial_replay_start',
  'logout_click',
  'intro_view',
  'intro_next',
  'intro_skip',
  'intro_done',
  'login_success',
  'taste_done',
  'taste_later',
  'ready_choice',
  'photo_open',
  'photo_save',
  'compare_open',
  'result_view',
  'item_choice',
  'shop_link_click',
  'chat_send',
  'chat_entry',
  'chat_message_sent',
  'chat_intent_classified',
  'chat_response_received',
  'chat_result_impression',
  'chat_action_impression',
  'chat_action_clicked',
  'chat_action_navigation_success',
  'chat_action_completed',
  'chat_action_failed',
  'chat_action_abandoned',
  'chat_reminder_accepted',
  'chat_reminder_scheduled',
  'chat_reminder_opened',
  'wardrobe_add_start',
  'wardrobe_add_done',
  'hint_view',
  'hint_click',
  'hint_close',
  'recommendation_view',
  'recommendation_empty',
  'recommendation_failed',
  'recommendation_next',
  'recommendation_anchor_select',
  'recommendation_date_change',
  'recommendation_item_click',
  'recommendation_combo_view',
  'recommendation_choice',
  'notification_prompt_view',
  'notification_consent',
  'notification_decline',
  'notification_permission',
  'notification_schedule_done',
  'notification_schedule_failed',
  'notification_cancel',
  'notification_open',
  'notification_recommendation_reselect',
] as const;

export type EventName = (typeof EVENT_NAMES)[number];
export type EventProps = Record<string, string | number | boolean | null>;

type QueuedEvent = AccountScopedOutboxRecord & {
  owner_user_id: string | null;
  session_id: string;
  name: EventName;
  ts: string;
  user_id: string | null;
  props: EventProps;
};
type StoredQueuedEvent = Omit<QueuedEvent, 'owner_user_id'> & { owner_user_id?: string | null };
type QuarantineReason = 'account_mismatch' | 'invalid_event' | 'permanent_http_error';
type QuarantinedEvent = QueuedEvent & {
  quarantined_at: number;
  quarantine_reason: QuarantineReason;
  last_http_status: number | null;
  last_error_code: string | null;
};
export type AnalyticsDeliveryDiagnostics = {
  pending_event_count: number;
  sent_event_count: number;
  failed_event_count: number;
  last_success_at: string | null;
  last_http_status: number | null;
  last_error_code: string | null;
  retry_count: number;
  quarantined_event_count: number;
};
type AnalyticsSessionRecord = { session_id: string; last_active_at: number; user_id: string | null };

const DEVICE_KEY = 'odit-device-v1';
const ANALYTICS_SESSION_KEY = 'odit-analytics-session-v1';
const EVENT_OUTBOX_KEY = 'odit-event-outbox-v1';
const EVENT_QUARANTINE_KEY = 'odit-event-quarantine-v1';
const EVENT_DIAGNOSTICS_KEY = 'odit-event-diagnostics-v1';
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const MAX_BATCH = 20;
const MAX_OUTBOX_EVENTS = 200;
const OUTBOX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FLUSH_MS = 2000;
const DELIVERY_TIMEOUT_MS = 20_000;

function randomId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  } catch {
    // 아래 방식으로 만든다.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function readDeviceId(): string {
  try {
    const stored = globalThis.localStorage?.getItem(DEVICE_KEY);
    if (stored && /^[A-Za-z0-9_-]{8,64}$/.test(stored)) return stored;
    const created = randomId();
    globalThis.localStorage?.setItem(DEVICE_KEY, created);
    return created;
  } catch {
    return randomId();
  }
}

const deviceId = typeof window === 'undefined' ? 'server-render' : readDeviceId();
const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
const appVersion = Constants.expoConfig?.version ?? 'unknown';
const analyticsVersion = process.env.EXPO_PUBLIC_ANALYTICS_VERSION ?? '2026-11-29-beta-v2';
export const MAX_CUSTOM_EVENT_PROPS = 9;
let queue: QueuedEvent[] = [];
let quarantine: QuarantinedEvent[] = [];
let diagnostics: AnalyticsDeliveryDiagnostics = {
  pending_event_count: 0,
  sent_event_count: 0,
  failed_event_count: 0,
  last_success_at: null,
  last_http_status: null,
  last_error_code: null,
  retry_count: 0,
  quarantined_event_count: 0,
};
let timer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let sending = false;
let memoryAnalyticsSession: AnalyticsSessionRecord | null = null;

function validQueuedEvent(value: unknown): value is StoredQueuedEvent {
  if (value === null || typeof value !== 'object') return false;
  const event = value as Partial<StoredQueuedEvent>;
  return typeof event.event_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(event.event_id) &&
    typeof event.enqueued_at === 'number' && Number.isFinite(event.enqueued_at) &&
    typeof event.attempts === 'number' && Number.isInteger(event.attempts) && event.attempts >= 0 &&
    (event.retry_not_before === undefined || (typeof event.retry_not_before === 'number' && Number.isFinite(event.retry_not_before))) &&
    typeof event.session_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(event.session_id) &&
    typeof event.name === 'string' && (EVENT_NAMES as readonly string[]).includes(event.name) &&
    typeof event.ts === 'string' && Number.isFinite(Date.parse(event.ts)) &&
    (event.user_id === null || typeof event.user_id === 'string') &&
    (event.owner_user_id === undefined || event.owner_user_id === null || typeof event.owner_user_id === 'string') &&
    event.props !== null && typeof event.props === 'object' && !Array.isArray(event.props);
}

function migrateQueuedEvent(event: StoredQueuedEvent): QueuedEvent {
  return { ...event, owner_user_id: event.owner_user_id === undefined ? event.user_id : event.owner_user_id };
}

function readOutbox(): QueuedEvent[] {
  try {
    const raw = globalThis.localStorage?.getItem(EVENT_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const records = Array.isArray(parsed) ? parsed.filter(validQueuedEvent).map(migrateQueuedEvent) : [];
    return compactOutbox(records, Date.now(), MAX_OUTBOX_EVENTS, OUTBOX_TTL_MS);
  } catch {
    return [];
  }
}

function validQuarantinedEvent(value: unknown): value is QuarantinedEvent {
  if (!validQueuedEvent(value)) return false;
  const event = value as Partial<QuarantinedEvent>;
  return typeof event.quarantined_at === 'number' && Number.isFinite(event.quarantined_at) &&
    ['account_mismatch', 'invalid_event', 'permanent_http_error'].includes(event.quarantine_reason ?? '') &&
    (event.last_http_status === null || typeof event.last_http_status === 'number') &&
    (event.last_error_code === null || typeof event.last_error_code === 'string');
}

function readQuarantine(): QuarantinedEvent[] {
  try {
    const raw = globalThis.localStorage?.getItem(EVENT_QUARANTINE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return compactOutbox(Array.isArray(parsed) ? parsed.filter(validQuarantinedEvent).map((event) => ({
      ...migrateQueuedEvent(event),
      quarantined_at: event.quarantined_at,
      quarantine_reason: event.quarantine_reason,
      last_http_status: event.last_http_status,
      last_error_code: event.last_error_code,
    })) : [], Date.now(), MAX_OUTBOX_EVENTS, OUTBOX_TTL_MS);
  } catch {
    return [];
  }
}

function readDiagnostics(): AnalyticsDeliveryDiagnostics {
  try {
    const raw = globalThis.localStorage?.getItem(EVENT_DIAGNOSTICS_KEY);
    if (!raw) return diagnostics;
    const value = JSON.parse(raw) as Partial<AnalyticsDeliveryDiagnostics>;
    return {
      pending_event_count: 0,
      sent_event_count: finiteCount(value.sent_event_count),
      failed_event_count: finiteCount(value.failed_event_count),
      last_success_at: typeof value.last_success_at === 'string' && Number.isFinite(Date.parse(value.last_success_at)) ? value.last_success_at : null,
      last_http_status: typeof value.last_http_status === 'number' ? value.last_http_status : null,
      last_error_code: safeDiagnosticCode(value.last_error_code),
      retry_count: finiteCount(value.retry_count),
      quarantined_event_count: 0,
    };
  } catch {
    return diagnostics;
  }
}

function finiteCount(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function safeDiagnosticCode(value: unknown): string | null {
  return typeof value === 'string' && /^[a-z0-9_]{1,48}$/.test(value) ? value : null;
}

function analyticsErrorCode(data: unknown, status: number): string {
  const value = (data as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof value === 'string' && /^[a-z0-9_]{1,48}$/.test(value) ? value : `http_${status}`;
}

/** 이벤트도 일반 API와 같은 refresh 함수를 쓰되, pagehide 전송을 위해 keepalive와 text/plain을 유지한다. */
async function sendAnalyticsEventBatch(body: object): Promise<AnalyticsDeliveryResult> {
  return await deliverWithTokenRefresh(accessTokenForRequest, async (accessToken) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_URL}/events`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain;charset=UTF-8', authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(body),
        keepalive: true,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null) as unknown;
      return {
        ok: response.ok,
        status: response.status,
        error_code: response.ok ? null : analyticsErrorCode(data, response.status),
      };
    } catch {
      return { ok: false, status: 0, error_code: 'network_error' };
    } finally {
      clearTimeout(timeout);
    }
  });
}

function persistDeliveryState(patch: Partial<AnalyticsDeliveryDiagnostics> = {}): void {
  diagnostics = {
    ...diagnostics,
    ...patch,
    pending_event_count: queue.length,
    quarantined_event_count: quarantine.length,
  };
  try {
    globalThis.localStorage?.setItem(EVENT_QUARANTINE_KEY, JSON.stringify(quarantine));
    globalThis.localStorage?.setItem(EVENT_DIAGNOSTICS_KEY, JSON.stringify(diagnostics));
  } catch {
    // 진단 저장 실패도 앱과 이벤트 queue 사용을 막지 않는다.
  }
}

export function getAnalyticsDeliveryDiagnostics(): AnalyticsDeliveryDiagnostics {
  return { ...diagnostics, pending_event_count: queue.length, quarantined_event_count: quarantine.length };
}

function persistOutbox(): void {
  queue = compactOutbox(queue, Date.now(), MAX_OUTBOX_EVENTS, OUTBOX_TTL_MS);
  try {
    globalThis.localStorage?.setItem(EVENT_OUTBOX_KEY, JSON.stringify(queue));
  } catch {
    // 저장 공간이 없으면 현재 페이지의 메모리 queue는 유지한다.
  }
  persistDeliveryState();
}

function serverCompatibleEvent(event: QueuedEvent): boolean {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(event.session_id) || !Number.isFinite(Date.parse(event.ts))) return false;
  if (event.user_id !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(event.user_id)) return false;
  const props = Object.entries(event.props);
  if (props.length > 12) return false;
  return props.every(([key, value]) => /^[a-z_]{1,32}$/.test(key) && (
    value === null || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && value.length <= 80)
  ));
}

function quarantineEvents(
  events: readonly QueuedEvent[],
  reason: QuarantineReason,
  result: { status: number; error_code: string | null } = { status: 0, error_code: null },
): void {
  if (events.length === 0) return;
  const ids = new Set(events.map((event) => event.event_id));
  queue = acknowledgeOutbox(queue, ids);
  const quarantinedAt = Date.now();
  quarantine = compactOutbox([
    ...quarantine,
    ...events.map((event) => ({
      ...event,
      quarantined_at: quarantinedAt,
      quarantine_reason: reason,
      last_http_status: result.status === 0 ? null : result.status,
      last_error_code: safeDiagnosticCode(result.error_code),
    })),
  ], Date.now(), MAX_OUTBOX_EVENTS, OUTBOX_TTL_MS);
  persistOutbox();
}

if (typeof window !== 'undefined') {
  queue = readOutbox();
  quarantine = readQuarantine();
  diagnostics = readDiagnostics();
  persistDeliveryState();
}

function readAnalyticsSession(): AnalyticsSessionRecord | null {
  try {
    const raw = globalThis.localStorage?.getItem(ANALYTICS_SESSION_KEY);
    if (raw) {
      const data = JSON.parse(raw) as Partial<AnalyticsSessionRecord>;
      if (
        typeof data.session_id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(data.session_id) &&
        typeof data.last_active_at === 'number' && Number.isFinite(data.last_active_at) &&
        (data.user_id === null || typeof data.user_id === 'string')
      ) {
        return { session_id: data.session_id, last_active_at: data.last_active_at, user_id: data.user_id ?? null };
      }
    }
  } catch {
    // localStorage를 못 쓰면 메모리 세션으로 폴백한다.
  }
  return memoryAnalyticsSession;
}

function writeAnalyticsSession(value: AnalyticsSessionRecord): void {
  memoryAnalyticsSession = value;
  try {
    globalThis.localStorage?.setItem(ANALYTICS_SESSION_KEY, JSON.stringify(value));
  } catch {
    // Safari 사생활 보호 모드 등에서는 이번 페이지 수명 동안만 유지한다.
  }
}

// 마지막 분석 이벤트 후 30분 동안은 새로고침·탭 닫기·Safari 재실행에도 같은 세션을 재사용한다.
// 익명 상태에서 로그인하는 것은 같은 사용 흐름이므로 세션을 유지하고 user_id만 붙인다.
// 반대로 로그인 사용자에서 로그아웃하거나 다른 사용자로 바뀌면 다음 이벤트부터 새 세션을 만든다.
function analyticsSessionId(userId: string | null, now: number): string {
  const stored = readAnalyticsSession();
  const timedOut = stored === null || now - stored.last_active_at >= SESSION_TIMEOUT_MS;
  const userChanged = stored !== null && stored.user_id !== null && stored.user_id !== userId;

  if (stored === null || timedOut || userChanged) {
    const created = { session_id: randomId(), last_active_at: now, user_id: userId };
    writeAnalyticsSession(created);
    return created.session_id;
  }

  const continued = {
    session_id: stored.session_id,
    last_active_at: now,
    user_id: stored.user_id ?? userId,
  };
  writeAnalyticsSession(continued);
  return continued.session_id;
}

type ScreenVisit = { screen: string; startedAt: number };
type HomeAnalyticsScreen = 'feed' | 'archive';
let currentScreenVisit: ScreenVisit | null = null;
let homeAnalyticsScreen: HomeAnalyticsScreen = 'feed';

// 화면마다 feed_view/login_view 같은 이벤트를 만들지 않고 공통 screen_view/screen_leave로 기록한다.
// 홈의 피드/모든 저장은 같은 URL(/)을 쓰므로 현재 논리 화면을 별도로 기억한다.
export function getHomeAnalyticsScreen(): HomeAnalyticsScreen {
  return homeAnalyticsScreen;
}

export function enterAnalyticsScreen(screen: string, props: EventProps = {}): void {
  const now = Date.now();
  const previous = currentScreenVisit;
  if (previous?.screen === screen) return;

  if (previous !== null) {
    track('screen_leave', {
      screen: previous.screen,
      next_screen: screen,
      duration_ms: Math.max(0, now - previous.startedAt),
    });
  }

  track('screen_view', { screen, previous_screen: previous?.screen ?? null, ...props });
  currentScreenVisit = { screen, startedAt: now };
}

export function setHomeAnalyticsScreen(screen: HomeAnalyticsScreen, props: EventProps = {}): void {
  homeAnalyticsScreen = screen;
  enterAnalyticsScreen(screen, props);
}

export function recordAnalyticsBackground(): boolean {
  const current = currentScreenVisit;
  if (current === null) return false;
  track('app_background', {
    screen: current.screen,
    duration_ms: Math.max(0, Date.now() - current.startedAt),
  });
  return true;
}

export function resumeAnalyticsScreen(): void {
  if (currentScreenVisit !== null) currentScreenVisit.startedAt = Date.now();
}

// 서버 규칙에 맞게 속성을 다듬는다: 이름은 영소문자·밑줄, 값은 짧은 글자·숫자·참거짓만, 최대 12개.
export function prepareEventProps(
  props: EventProps,
  metadata: EventProps = { client_event_id: 'contract-check', app_version: appVersion, analytics_version: analyticsVersion },
): EventProps {
  const entries = Object.entries(props);
  if (entries.length > MAX_CUSTOM_EVENT_PROPS) throw new Error('analytics_props_limit_exceeded');
  const out: EventProps = {};
  for (const [key, value] of [...Object.entries(metadata), ...entries]) {
    if (!/^[a-z_]{1,32}$/.test(key)) throw new Error('analytics_prop_key_invalid');
    if (typeof value === 'string') out[key] = value.slice(0, 80);
    else if (typeof value === 'number') {
      if (Number.isFinite(value)) out[key] = value;
      else throw new Error('analytics_prop_value_invalid');
    } else if (typeof value === 'boolean' || value === null) out[key] = value;
    else throw new Error('analytics_prop_value_invalid');
  }
  if (Object.keys(out).length > 12) throw new Error('analytics_props_limit_exceeded');
  return out;
}

export function newAnalyticsId(): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  } catch {
    // UUID 형식의 로컬 fallback을 사용한다.
  }
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((Number.parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8).join('')}-${hex.slice(8, 12).join('')}-${hex.slice(12, 16).join('')}-${hex.slice(16, 20).join('')}-${hex.slice(20).join('')}`;
}

export function track(name: EventName, props: EventProps = {}): void {
  if (typeof window === 'undefined') return; // 서버에서 미리 그릴 때는 보내지 않는다.
  try {
    const userId = getSession()?.userId ?? null;
    const now = Date.now();
    const eventSessionId = analyticsSessionId(userId, now);

    // 30분 타임아웃이나 사용자 전환으로 세션이 바뀌면 이전 세션 큐를 먼저 보낸다.
    if (queue.length > 0 && queue[queue.length - 1].session_id !== eventSessionId) flushEvents();

    const eventId = randomId();
    queue.push({
      event_id: eventId,
      enqueued_at: now,
      attempts: 0,
      session_id: eventSessionId,
      name,
      ts: new Date(now).toISOString(),
      user_id: userId,
      owner_user_id: userId,
      props: prepareEventProps(props, { client_event_id: eventId, app_version: appVersion, analytics_version: analyticsVersion }),
    });
    persistOutbox();
    if (queue.length >= MAX_BATCH) flushEvents();
    else if (timer === null) timer = setTimeout(flushEvents, FLUSH_MS);
  } catch (error) {
    if (process.env.NODE_ENV !== 'production') globalThis.console?.warn('Analytics event rejected', name, error);
    // 기록은 앱 사용을 막지 않는다.
  }
}

async function sendPendingEvents(): Promise<void> {
  if (sending || queue.length === 0) return;
  const authenticatedUserId = getSession()?.userId ?? null;
  if (authenticatedUserId === null) {
    persistDeliveryState({ last_http_status: 401, last_error_code: 'authentication_required' });
    return;
  }

  // v1 queue를 현재 JWT 기준으로 나눈다. 다른 계정 이벤트는 pending 상태와 원본 식별자를 유지하되 이번 전송에서 제외한다.
  // 해당 계정이 다시 로그인하면 자기 queue로 전송할 수 있으므로 영구 quarantine으로 옮기지 않는다.
  let accountQueue = partitionOutboxByAccount(queue, authenticatedUserId).eligible;
  let eligibleQueue = partitionOutboxByRetry(accountQueue, Date.now()).due;
  const invalid = eligibleQueue.filter((event) => !serverCompatibleEvent(event));
  quarantineEvents(invalid, 'invalid_event', { status: 400, error_code: 'invalid_request' });
  accountQueue = partitionOutboxByAccount(queue, authenticatedUserId).eligible;
  eligibleQueue = partitionOutboxByRetry(accountQueue, Date.now()).due;
  if (eligibleQueue.length === 0) {
    persistDeliveryState();
    scheduleNextEligibleFlush(authenticatedUserId);
    return;
  }

  const firstSessionId = eligibleQueue[0]!.session_id;
  let batchSize = 0;
  while (batchSize < eligibleQueue.length && batchSize < MAX_BATCH && eligibleQueue[batchSize]!.session_id === firstSessionId) batchSize += 1;
  const queued = eligibleQueue.slice(0, batchSize);
  sending = true;
  try {
    const resolution = await resolveOutboxDelivery(queued, async (records) => {
      const events = records.map(({
        session_id: _sessionId,
        event_id: _eventId,
        enqueued_at: _enqueuedAt,
        attempts: _attempts,
        owner_user_id: _ownerUserId,
        ...event
      }) => event);
      return await sendAnalyticsEventBatch({ device_id: deviceId, session_id: firstSessionId, platform, events });
    });

    const acknowledgedIds = new Set(resolution.acknowledged.map((event) => event.event_id));
    queue = acknowledgeOutbox(queue, acknowledgedIds);
    for (const item of resolution.quarantined) {
      quarantineEvents([item.record], 'permanent_http_error', item.result);
    }
    const retryIds = new Set(resolution.retry.map((event) => event.event_id));
    queue = markOutboxFailed(queue, retryIds, Date.now());
    const lastAttempt = resolution.attempts.at(-1) ?? null;
    persistOutbox();
    persistDeliveryState({
      sent_event_count: diagnostics.sent_event_count + resolution.acknowledged.length,
      failed_event_count: diagnostics.failed_event_count + resolution.quarantined.length + resolution.retry.length,
      last_success_at: resolution.acknowledged.length > 0 ? new Date().toISOString() : diagnostics.last_success_at,
      last_http_status: lastAttempt?.status ?? diagnostics.last_http_status,
      last_error_code: lastAttempt?.ok === true ? null : safeDiagnosticCode(lastAttempt?.error_code),
      retry_count: diagnostics.retry_count + resolution.retry.length,
    });

    scheduleNextEligibleFlush(getSession()?.userId ?? null);
  } catch {
    const eventIds = new Set(queued.map((event) => event.event_id));
    queue = markOutboxFailed(queue, eventIds, Date.now());
    persistOutbox();
    persistDeliveryState({
      failed_event_count: diagnostics.failed_event_count + queued.length,
      last_http_status: 0,
      last_error_code: 'delivery_internal_error',
      retry_count: diagnostics.retry_count + queued.length,
    });
    scheduleNextEligibleFlush(getSession()?.userId ?? null);
  } finally {
    sending = false;
  }
}

function scheduleNextEligibleFlush(authenticatedUserId: string | null): void {
  if (authenticatedUserId === null) return;
  const accountQueue = partitionOutboxByAccount(queue, authenticatedUserId).eligible;
  if (accountQueue.length === 0) return;
  const now = Date.now();
  const { due, deferred } = partitionOutboxByRetry(accountQueue, now);
  const delay = due.length > 0
    ? 0
    : Math.max(0, Math.min(...deferred.map((event) => event.retry_not_before ?? now)) - now);
  if (retryTimer !== null) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => { retryTimer = null; flushEvents(); }, delay);
}

export function flushEvents(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  void sendPendingEvents();
}

// 탭을 닫거나 다른 앱으로 갈 때 남은 기록을 보낸다.
if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('pagehide', flushEvents);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushEvents();
  });
  window.addEventListener('online', flushEvents);
  if (queue.length > 0) timer = setTimeout(flushEvents, 0);
}
