import { cancelWithAdapter, scheduleWithAdapter, webNotificationSupport, type ScheduledNotification, type ScheduleResult } from './notificationCore';
import { getNotificationSettings, saveNotificationSettings, type ReminderRegion } from './notificationSettings';
import { getSession } from './session';
import { getRegion } from './weather';

const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://gctbcanltqgcymdlplyr.supabase.co').replace(/\/+$/, '');
const BASE = (process.env.EXPO_PUBLIC_NOTIFICATIONS_URL ?? `${SUPABASE_URL}/functions/v1/notifications`).replace(/\/+$/, '');
const ACCOUNT_KEY = 'odit-notification-account-v1';

function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const raw = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function jsonRequest(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const accessToken = getSession()?.accessToken;
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...(init?.headers ?? {}), ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof body.error === 'object' ? 'notification_request_failed' : `notification_http_${response.status}`);
  return body;
}

// 알림 문구의 날씨 지역(11/30, 시안 A "아침 6° · 낮 13° · 맑음 / 코트나 경량패딩 입기 좋은 날이에요"):
// 알림 받을 지역(마이 › 코디 알림에서 고른 곳, 없으면 코디 탭 날씨 지역)의 위도 · 경도를 약 1km로 줄여 보낸다(서버도 한 번 더 줄인다).
function reminderRegion(userId: string, region?: ReminderRegion): ReminderRegion {
  const saved = getNotificationSettings(userId).region;
  const valid = saved !== undefined && typeof saved.name === 'string' && Number.isFinite(saved.lat) && Number.isFinite(saved.lon);
  const at = region ?? (valid ? saved : getRegion());
  return { name: at.name, lat: Math.round(at.lat * 100) / 100, lon: Math.round(at.lon * 100) / 100, ...(at.current === true ? { current: true } : {}) };
}

export async function scheduleRecommendationNotification(userId: string, lookId: string, now = new Date(), region?: ReminderRegion): Promise<ScheduleResult> {
  const place = reminderRegion(userId, region);
  const support = webNotificationSupport();
  const result = await scheduleWithAdapter({
    support,
    requestPermission: async () => Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission(),
    subscribe: async () => {
      const config = await jsonRequest('/config');
      if (typeof config.vapid_public_key !== 'string') throw new Error('missing_vapid_key');
      await navigator.serviceWorker.register('/notification-sw.js');
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(config.vapid_public_key) });
      const subscribed = await jsonRequest('/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: userId, subscription: subscription.toJSON(), user_agent: navigator.userAgent }) });
      if (typeof subscribed.subscription_id !== 'string' || typeof subscribed.access_token !== 'string') throw new Error('invalid_subscription_response');
      return { subscriptionId: subscribed.subscription_id, accessToken: subscribed.access_token };
    },
    schedule: async (identity, scheduledFor) => {
      const scheduled = await jsonRequest('/schedule', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: userId, subscription_id: identity.subscriptionId, access_token: identity.accessToken, look_id: lookId, scheduled_for: scheduledFor, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, lat: place.lat, lon: place.lon }) });
      const schedule = scheduled.schedule as Record<string, unknown> | undefined;
      if (!schedule || typeof schedule.id !== 'string' || typeof schedule.scheduled_for !== 'string') throw new Error('invalid_schedule_response');
      return { scheduleId: schedule.id, scheduledFor: schedule.scheduled_for };
    },
  }, now);
  if (result.ok) {
    globalThis.localStorage?.setItem(ACCOUNT_KEY, userId);
    saveNotificationSettings(userId, { enabled: true, hour: now.getHours(), minute: now.getMinutes(), reservation: result.value, region: place });
  }
  return result;
}

export async function protectNotificationAccount(userId: string | null): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  let owner: string | null = null;
  try { owner = globalThis.localStorage?.getItem(ACCOUNT_KEY) ?? null; } catch { return; }
  if (owner === null || owner === userId) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/notification-sw.js');
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
  } catch { /* 다음 구독 시 서버가 이전 계정 예약도 취소한다. */ }
  try { globalThis.localStorage?.removeItem(ACCOUNT_KEY); } catch { /* noop */ }
}

export async function cancelRecommendationNotification(userId: string, value: ScheduledNotification): Promise<boolean> {
  return cancelWithAdapter(async () => {
    await jsonRequest('/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user_id: userId, schedule_id: value.scheduleId, access_token: value.accessToken }) });
  });
}
