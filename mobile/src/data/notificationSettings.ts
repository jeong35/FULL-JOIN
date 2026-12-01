import { useSyncExternalStore } from 'react';
import type { ScheduledNotification } from './notificationCore';

// region: 알림 받을 지역(11/30 은재 님 "코디 알람에서 알람 받을 위치를 설정할 수 있게"). 마이 › 코디 알림에서 고르고,
// 안 골랐으면 처음 켤 때의 코디 탭 날씨 지역. 서버 예약에 이 좌표가 들어 있어 알림 문구의 날씨가 된다.
export type ReminderRegion = { name: string; lat: number; lon: number; current?: boolean };
export type NotificationSettings = { enabled: boolean; hour: number; minute: number; reservation?: ScheduledNotification; region?: ReminderRegion };
const defaults: NotificationSettings = { enabled: false, hour: 8, minute: 0 };
const cache = new Map<string, NotificationSettings>();
const listeners = new Set<() => void>();
export function getNotificationSettings(user: string): NotificationSettings {
  if (!cache.has(user)) {
    let value = defaults;
    try {
      const raw = JSON.parse(globalThis.localStorage?.getItem(`odit-reminder:${user}`) ?? 'null');
      if (raw && Number.isInteger(raw.hour) && raw.hour >= 0 && raw.hour < 24 && Number.isInteger(raw.minute) && raw.minute >= 0 && raw.minute < 60) value = raw;
    } catch { /* no saved settings */ }
    cache.set(user, value);
  }
  return cache.get(user)!;
}
export function saveNotificationSettings(user: string, value: NotificationSettings): void {
  globalThis.localStorage?.setItem(`odit-reminder:${user}`, JSON.stringify(value));
  cache.set(user, value);
  listeners.forEach((listener) => listener());
}
export function useNotificationSettings(user: string): NotificationSettings {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => getNotificationSettings(user), () => defaults);
}
