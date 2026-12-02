// 날짜마다 오늘의 룩 맨 앞에 처음 보여 준 룩(12/02 은재 님 "전날에 나온 코디랑 다르게 해야 하지 않을까요, 확정 안 해도").
// '오늘 코디로 정하기'를 안 눌러도 어제 맨 앞에 본 룩은 오늘 뒤로 보낸다(recentWear.ts). 계정마다 이 기기에, 2주치만.
import { useSyncExternalStore } from 'react';

import { addDays } from './dates';

const KEY = 'odit-shown-looks-v1';
const KEEP_DAYS = 14;
type Store = Record<string, Record<string, string>>; // 계정 → 날짜 → 룩 id

function read(): Store {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

let store: Store = read();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const EMPTY: Readonly<Record<string, string>> = {};

export function useShownLooks(userId: string): Readonly<Record<string, string>> {
  return useSyncExternalStore(subscribe, () => store[userId] ?? EMPTY, () => EMPTY);
}

// 그날 처음 보여 준 룩만 남긴다(그날 안에서 다시 열어도 바뀌지 않게).
export function recordShownLook(userId: string, date: string, lookId: string) {
  const mine = store[userId] ?? {};
  if (mine[date] !== undefined) return;
  const oldest = addDays(date, -KEEP_DAYS);
  const kept = Object.fromEntries(Object.entries(mine).filter(([day]) => day >= oldest));
  store = { ...store, [userId]: { ...kept, [date]: lookId } };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(store));
  } catch {
    // 기기에 못 남겨도 화면은 그대로
  }
  listeners.forEach((listener) => listener());
}
