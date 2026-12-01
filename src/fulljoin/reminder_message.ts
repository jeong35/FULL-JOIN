// 코디 알림 문구(11/30 은재 님 "알람 멘트는 오늘 날씨와 오늘 적합한 아우터 추천", 시안 A).
// 제목 = 아침 · 낮 기온과 하늘, 본문 = 아침 기온에 맞는 겉옷 종류. 내 옷장 옷 이름은 넣지 않는다(잠금 화면에 보이므로, docs/NOTIFICATIONS.md).
// 겉옷 단계는 앱의 기온별 옷차림 표(mobile/src/data/weather.ts, 겉옷은 아침 최저 기준 · needsOuter = 14° 이하)와 같다.
// 저녁(18시~)에 오는 알림은 내일 날씨로 쓴다. 날씨를 못 받으면 예전 문구(GENERIC_REMINDER)로 보낸다.
import type { DayWeather } from "./weather.ts";

export type ReminderText = { title: string; body: string };

export const GENERIC_REMINDER: ReminderText = {
  title: "오늘은 어떤 코디로 입을까요?",
  body: "오딧에서 오늘의 날씨와 내 옷장에 맞는 코디를 골라보세요.",
};

const RAINY = new Set(["비", "비/눈", "눈", "소나기"]);
export const RAIN_POP = 60;
export const EVENING_HOUR = 18;
// 더운 날(낮 28° 이상) · 여름 아침(20° 이상): 겉옷 대신 얇은 옷, 에어컨 대비 얇은 겉옷(11/30 은재 님, 앱 코디 탭 날씨 상자와 같은 말).
export const HOT_MAX = 28;

/** 아침 최저 기온에 맞는 겉옷 종류(문장 앞부분). 겉옷이 필요 없는 날(15° 이상)은 null. */
export function outerFor(min: number): string | null {
  if (min <= 4) return "패딩이나 두꺼운 코트";
  if (min <= 8) return "코트나 경량패딩";
  if (min <= 11) return "트렌치코트나 야상";
  if (min <= 14) return "가벼운 재킷이나 카디건";
  return null;
}

export function reminderText(day: Pick<DayWeather, "min" | "max" | "sky" | "pop">, tomorrow = false): ReminderText {
  const outer = outerFor(day.min);
  const rainy = RAINY.has(day.sky) || day.pop >= RAIN_POP;
  const first = outer !== null
    ? `${outer} 입기 좋은 날이에요.`
    : day.max >= HOT_MAX
      ? "더워요. 반팔이나 린넨처럼 얇고 시원한 옷이 좋아요."
      : day.min >= 20
        ? "얇은 옷이 좋아요. 에어컨 대비 얇은 겉옷 하나 챙기세요."
        : "겉옷 없이도 괜찮은 날이에요.";
  return {
    title: `${tomorrow ? "내일 " : ""}아침 ${day.min}° · 낮 ${day.max}° · ${day.sky}`,
    body: `${first} ${rainy ? "우산도 챙기세요." : "눌러서 내 옷장 코디 보기"}`,
  };
}

/** 알림이 가는 시각(그 사람의 시간대)이 저녁이면 내일 날씨를 쓴다. */
export function isEvening(at: Date, timezone: string): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(at));
  return hour >= EVENING_HOUR;
}

/** 위도 · 경도를 소수 둘째 자리(약 1km)로 줄인다. 한국 밖이거나 숫자가 아니면 null. */
export function roundedKoreaPoint(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 32.5 || lat > 39 || lon < 124 || lon > 132) return null;
  return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}
