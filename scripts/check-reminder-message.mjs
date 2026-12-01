// 코디 알림 문구(11/30 시안 A: 날씨 + 오늘 입기 좋은 겉옷 종류) — src/fulljoin/reminder_message.ts
import assert from "node:assert/strict";

import { GENERIC_REMINDER, isEvening, outerFor, reminderText, roundedKoreaPoint } from "../src/fulljoin/reminder_message.ts";

// 겉옷 단계는 앱 기온표(아침 최저)와 같다: 4° 이하 / 5~8° / 9~11° / 12~14° / 15° 이상은 겉옷 없이
assert.equal(outerFor(-3), "패딩이나 두꺼운 코트");
assert.equal(outerFor(4), "패딩이나 두꺼운 코트");
assert.equal(outerFor(5), "코트나 경량패딩");
assert.equal(outerFor(8), "코트나 경량패딩");
assert.equal(outerFor(9), "트렌치코트나 야상");
assert.equal(outerFor(12), "가벼운 재킷이나 카디건");
assert.equal(outerFor(14), "가벼운 재킷이나 카디건");
assert.equal(outerFor(15), null);

assert.deepEqual(reminderText({ min: 6, max: 13, sky: "맑음", pop: 10 }), {
  title: "아침 6° · 낮 13° · 맑음",
  body: "코트나 경량패딩 입기 좋은 날이에요. 눌러서 내 옷장 코디 보기",
});
assert.equal(reminderText({ min: 2, max: 9, sky: "맑음", pop: 10 }).body, "패딩이나 두꺼운 코트 입기 좋은 날이에요. 눌러서 내 옷장 코디 보기");
// 비 · 눈이 오거나 비 올 확률이 높으면 우산 한 줄, 저녁 알림은 내일 날씨
assert.equal(reminderText({ min: 10, max: 15, sky: "비", pop: 80 }).body, "트렌치코트나 야상 입기 좋은 날이에요. 우산도 챙기세요.");
assert.equal(reminderText({ min: 16, max: 24, sky: "구름 많음", pop: 60 }).body, "겉옷 없이도 괜찮은 날이에요. 우산도 챙기세요.");
// 여름: 더운 날은 얇고 시원한 옷, 아침 20° 이상은 에어컨 대비 얇은 겉옷
assert.equal(reminderText({ min: 25, max: 32, sky: "맑음", pop: 0 }).body, "더워요. 반팔이나 린넨처럼 얇고 시원한 옷이 좋아요. 눌러서 내 옷장 코디 보기");
assert.equal(reminderText({ min: 21, max: 26, sky: "흐림", pop: 0 }).body, "얇은 옷이 좋아요. 에어컨 대비 얇은 겉옷 하나 챙기세요. 눌러서 내 옷장 코디 보기");
assert.equal(reminderText({ min: -1, max: 5, sky: "흐림", pop: 20 }, true).title, "내일 아침 -1° · 낮 5° · 흐림");
// 내 옷장 옷 이름은 문구에 없다(잠금 화면에 보임)
assert.doesNotMatch(JSON.stringify(reminderText({ min: 2, max: 9, sky: "맑음", pop: 0 })), /내 옷장의/u);
assert.match(GENERIC_REMINDER.title, /코디/u);

// 저녁(18시~) 판단은 그 사람의 시간대로: 2026-11-30 09:00Z = 서울 18:00
assert.equal(isEvening(new Date("2026-11-30T09:00:00Z"), "Asia/Seoul"), true);
assert.equal(isEvening(new Date("2026-11-29T23:00:00Z"), "Asia/Seoul"), false);

// 위치는 한국 안만, 약 1km로 줄여 저장
assert.deepEqual(roundedKoreaPoint(37.27494, 127.05671), { lat: 37.27, lon: 127.06 });
assert.equal(roundedKoreaPoint(35.68, 139.76), null);
assert.equal(roundedKoreaPoint("37.2", 127), null);
assert.equal(roundedKoreaPoint(undefined, undefined), null);

console.log("reminder message ok");
