// 옷장 옷의 사진(배경 지운 사진)과 옷장 보기 방식(그림 · 사진). 11/22 사진으로 옷 추가 시안.
// - 서버에 사진 칸(photo_path)이 생기기 전까지는 이 기기에만 저장한다(계정마다 따로).
//   웹은 브라우저 저장 공간(localStorage), 앱(Expo Go·설치 앱)은 앱 문서 폴더의 파일 하나(11/23 — 전에는 켜 둔 동안만 기억).
// - 옷장 기본은 그림. 사진 있는 옷은 칸을 옆으로 밀거나 옷 자세히에서 넘기면 사진이 보인다.
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { getSession, useSession } from './session';

export type WardrobePhoto = {
  // data:image/...;base64 주소. 배경을 지웠으면 PNG, 아직 못 지웠으면 네모로 자른 JPEG.
  uri: string;
  // 사진에서 뽑은 옷 색(#RRGGBB). 서버 누끼가 생기면 채워진다.
  color: string | null;
  // 배경을 지운 사진인지.
  cutout: boolean;
  added_at: number;
};

export type ClosetView = 'icon' | 'photo';
// 옷장에 보일 옷: 전체 | 지금 계절 옷(12/01). 그림 · 사진처럼 기기에 기억한다.
export type ClosetSeason = 'all' | 'now';

const STORAGE_KEY = 'odit-wardrobe-photos-v1';
type Account = { photos: Record<string, WardrobePhoto>; view: ClosetView; season?: ClosetSeason };
type Store = Record<string, Account>;

const EMPTY_PHOTOS: Readonly<Record<string, WardrobePhoto>> = {};

// 앱: 문서 폴더(앱을 지우기 전까지 남는 곳)의 JSON 파일. 웹은 쓰지 않는다(expo-file-system이 웹을 안 받음).
const nativeFile = Platform.OS === 'web' ? null : new File(Paths.document, `${STORAGE_KEY}.json`);

function loadRaw(): string | null {
  if (nativeFile === null) return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  return nativeFile.exists ? nativeFile.textSync() : null;
}

function saveRaw(raw: string) {
  if (nativeFile === null) {
    globalThis.localStorage?.setItem(STORAGE_KEY, raw);
    return;
  }
  if (!nativeFile.exists) nativeFile.create();
  nativeFile.writeSync(raw);
}

function read(): Store {
  try {
    const raw = loadRaw();
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

let store: Store = read();
const listeners = new Set<() => void>();

// 저장 공간이 모자라면 false(이번 방문 동안은 화면에 남는다).
function write(next: Store): boolean {
  store = next;
  let saved = true;
  try {
    saveRaw(JSON.stringify(next));
  } catch {
    saved = false;
  }
  for (const listener of listeners) listener();
  return saved;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function accountKey(): string {
  return getSession()?.userId ?? 'guest';
}

function accountOf(key: string): Account {
  return store[key] ?? { photos: {}, view: 'icon' };
}

export function useWardrobePhotos(): Readonly<Record<string, WardrobePhoto>> {
  const key = useSession()?.userId ?? 'guest';
  return useSyncExternalStore(subscribe, () => store[key]?.photos ?? EMPTY_PHOTOS, () => EMPTY_PHOTOS);
}

export function useWardrobePhoto(itemId: string | undefined): WardrobePhoto | undefined {
  const photos = useWardrobePhotos();
  return itemId === undefined ? undefined : photos[itemId];
}

export function setWardrobePhoto(itemId: string, photo: Omit<WardrobePhoto, 'added_at'>): boolean {
  const key = accountKey();
  const account = accountOf(key);
  return write({ ...store, [key]: { ...account, photos: { ...account.photos, [itemId]: { ...photo, added_at: Date.now() } } } });
}

export function removeWardrobePhotos(itemIds: readonly string[]) {
  const key = accountKey();
  const account = accountOf(key);
  if (!itemIds.some((id) => account.photos[id] !== undefined)) return;
  const photos = { ...account.photos };
  for (const id of itemIds) delete photos[id];
  write({ ...store, [key]: { ...account, photos } });
}

export function useClosetView(): ClosetView {
  const key = useSession()?.userId ?? 'guest';
  return useSyncExternalStore(subscribe, () => store[key]?.view ?? 'icon', () => 'icon');
}

export function setClosetView(view: ClosetView) {
  const key = accountKey();
  const account = accountOf(key);
  if (account.view === view) return;
  write({ ...store, [key]: { ...account, view } });
}

// 처음은 전체(옷을 넣자마자 안 보이면 놀라니까).
export function useClosetSeason(): ClosetSeason {
  const key = useSession()?.userId ?? 'guest';
  return useSyncExternalStore(subscribe, () => store[key]?.season ?? 'all', () => 'all');
}

export function setClosetSeason(season: ClosetSeason) {
  const key = accountKey();
  const account = accountOf(key);
  if ((account.season ?? 'all') === season) return;
  write({ ...store, [key]: { ...account, season } });
}
