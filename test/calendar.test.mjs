import { weatherUrl, describeWeather } from "../src/forecast.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { day, calendarText, dateInTaipei, birthday, shift } from "../src/calendar.mjs";
test("UTC rollover is Taipei midnight", () => {
  assert.equal(dateInTaipei(new Date("2026-12-24T16:00Z")), "2026-12-25");
  assert.equal(shift("2026-12-31", 1), "2027-01-01");
  assert.equal(birthday("2026-12-19", "2024-07-21").age, "2 歲 4 個月");
  assert.equal(birthday("2027-07-21", "2024-07-21").isBirthday, true);
});
test("campus and national calendars remain distinct", () => {
  assert.match(calendarText("2026-12-19"), /12\/21.*期末/);
  assert.match(day("2026-12-25").holiday, /行憲/);
  assert.equal(day("2026-12-25").campus[0], "期末考週");
  assert.deepEqual(day("2026-12-28").campus, ["彈性週，可能有補課或考試", "寒假"]);
  assert.equal(day("2027-02-01").start.length, 0);
  assert.equal(day("2027-02-10").holiday, "春節補假");
  assert.equal(day("2027-02-22").start[0], "第二學期開始上課");
  assert.equal(day("2027-09-15").holiday, "中秋節");
  assert.match(calendarText("2028-07-04"), /尚無新年度/);
  assert.equal(day("2027-08-31", { "2027-08-31": "國慶日" }).holiday, "");
});
test("no fabricated weather on missing values", () => {
  const u = new URL(weatherUrl());
  assert.equal(u.searchParams.get("timezone"), "Asia/Taipei");
  assert.throws(() => describeWeather({ daily: { time: ["2026-12-19"] } }, "2026-12-19"));
});
test("Open-Meteo keeps snow showers separate from rain and rejects unknown or impossible readings", () => {
  const date = "2026-12-19";
  const check = (code, rain = 55) =>
    describeWeather(
      {
        daily: {
          time: [date],
          temperature_2m_min: [1],
          temperature_2m_max: [5],
          precipitation_probability_max: [rain],
          weather_code: [code],
        },
      },
      date,
    );
  assert.equal(check(85).condition, "降雪");
  assert.equal(check(80).condition, "陣雨");
  assert.throws(() => check(87));
  assert.throws(() => check(3, 101));
});

test("only a private, valid date sets an exact age and birthday", () => {
  for (const value of [null, undefined, "2023-02-30", "2030-10-04", "bad", ""]) {
    assert.deepEqual(birthday("2026-10-04", value), { age: "年輕成貓", isBirthday: false });
  }
  assert.deepEqual(birthday("2026-10-04", "2023-10-04"), { age: "3 歲", isBirthday: true });
});
