import test from "node:test";
import assert from "node:assert/strict";
import { digest } from "../src/digest.mjs";
import { shift, upcoming, NTU } from "../src/calendar.mjs";
import { readFileSync } from "node:fs";
import { respond } from "../src/respond.mjs";
import { forecastSample } from "./weather-fixture.mjs";

const origin = "https://example.com";
const data = { PUBLIC_ORIGIN: origin, KNOWN_DATE: "2025-12-25" };
const io = { fetch: async () => forecastSample(), now: new Date("2026-12-19T00:17Z") };
test("one carousel, guest only gets weather, no unrelated cat images or filler", async () => {
  const date = "2026-12-25";
  const [a] = await digest(date, data, io);
  const [b] = await digest(date, { ...data, WEATHER_ONLY: true }, io);
  assert.equal(a.contents.type, "carousel");
  assert.equal(a.contents.contents.length, 2);
  assert.equal(b.contents.type, "bubble");
  assert.match(a.altText, /台北.*行憲紀念日.*相遇紀念日/);
  assert.match(JSON.stringify(a), /認識第 366 天/);
  assert.doesNotMatch(JSON.stringify(b), /聖誕|台大|行憲|認識|小雲|紀念|生日|農曆|calendar/);
  const [weather, calendar] = a.contents.contents;
  assert.deepEqual(b.contents, weather);
  assert.match(JSON.stringify(weather), /星期五/);
  assert.doesNotMatch(JSON.stringify(weather), /"image"|任務|宜忌|甩|喵|白貓|食物/);
  const title = calendar.body.contents[0].contents[0];
  assert.equal(title.url, origin + "/brief/calendar.png");
  const png = readFileSync("static" + new URL(title.url).pathname);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [600, 150]);
  for (const page of a.contents.contents) assert.ok(Buffer.byteLength(JSON.stringify(page)) < 12000);
});
test("real date ranges and birthdays survive the calendar boundary, outages never fake percentages", async () => {
  const date = "2026-12-20";
  const w = {
    place: "台北",
    source: "中央氣象署",
    url: "https://example.com/",
    periods: [],
    condition: "陣雨",
    rain: 73,
    degrees: "14–16°C",
  };
  const [tomorrow] = await digest(date, {}, { forecasts: new Map([["台北", w]]) });
  const payload = JSON.stringify(tomorrow);
  assert.match(payload, /農曆冬月十二/);
  assert.match(tomorrow.altText, /明天起是台大期末考週/);
  assert.match(payload, /12\/21–25.*台大期末考週.*12\/25.*行憲紀念日.*12\/28 起.*彈性週、寒假/);
  assert.ok(payload.includes(NTU));
  assert.match(payload, /73%.*分時預報不完整/);
  assert.doesNotMatch(payload, /早上|中午|傍晚|undefined|NaN/);
  assert.equal(upcoming("2026-12-31")[0].date, "2027-01-01");
  const [failed] = await digest("2027-01-01", data, { fetch: async () => new Response("", { status: 502 }) });
  assert.match(failed.altText, /元旦/);
  assert.match(JSON.stringify(failed), /氣象署/);
  assert.doesNotMatch(JSON.stringify(failed), /°C|%|昨天|沒拿到/);
});
test("daily layouts fit the LINE size budget and each shortcut routes locally", async () => {
  const commands = new Set();
  for (let i = 0; i < 31; i++) {
    const d = shift("2026-12-19", i);
    const [message] = await digest(d, data, { ...io, fetch: async () => forecastSample(d, true) });
    const [weather, calendar] = message.contents.contents;
    assert.ok(!JSON.stringify(message).includes("undefined"));
    assert.match(JSON.stringify(weather), /13–19°C/);
    for (const page of [weather, calendar]) assert.ok(Buffer.byteLength(JSON.stringify(page)) < 12000);
    for (const { action } of message.quickReply.items) commands.add(action.text);
  }
  for (const t of commands) {
    const state = {};
    const [result] = await respond({ type: "message", message: { type: "text", text: t } }, state, {}, io);
    assert.ok(result);
    if (t === "找小雲") assert.equal(state.turns[0][1], result.altText);
    else assert.equal(state.turns, undefined);
  }
  assert.deepEqual([...commands], ["明天天氣", "更換城市", "找小雲"]);
});
test("asking for this cat's photo never selects another cat", async () => {
  for (const text of ["小雲照片", "小昀的照片", "給我看你的照片"]) {
    const result = await respond({ type: "message", message: { type: "text", text } }, {}, {}, io);
    assert.equal(result.length, 1);
    assert.equal(result[0].type, "text");
    assert.doesNotMatch(result[0].text, /https|Pexels/);
  }
});
