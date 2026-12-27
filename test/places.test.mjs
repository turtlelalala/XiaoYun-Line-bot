import { forecastSample } from "./weather-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { cityKey, loadPref, savePref, readRemote, readRequest } from "../src/preferences.mjs";
import { tables, handle, prune } from "../src/line.mjs";
import { weatherRequest, nearest } from "../src/places.mjs";
import { weatherUrl } from "../src/forecast.mjs";
import { dateInTaipei } from "../src/calendar.mjs";
import { morningBatch } from "../src/delivery.mjs";
import { digest } from "../src/digest.mjs";
import { respond } from "../src/respond.mjs";

const secret = "unit-test-only";
const now = new Date("2026-12-25T00:17Z");
const fixture = () => {
  const db = new DatabaseSync(":memory:");
  const sql = (s, ...args) => db.prepare(s).all(...args);
  tables(sql);
  return sql;
};
test("an old Taipei alias follows the private district, a named district stays explicit", () => {
  const db = fixture();
  savePref(db, "alias", "台北", false);
  savePref(db, "district", "信義區", false);
  assert.equal(loadPref(db, "alias", "萬華區").city, "萬華區");
  assert.equal(loadPref(db, "district", "萬華區").city, "信義區");
  assert.equal(nearest(25.033, 121.5654), "信義區");
  const io = { district: "萬華區", city: "新竹" };
  assert.equal(weatherRequest({}, "台北要帶傘嗎", io).city, "萬華區");
  assert.equal(weatherRequest({}, "台北市信義區天氣", io).city, "信義區");
  assert.equal(weatherRequest({}, "我的天氣", io).city, "新竹");
});
test("a location offers nearest city without transmitting, saving or echoing raw coordinates", async () => {
  assert.equal(nearest(25.019, 121.54), "大安區");
  assert.equal(nearest(-100, 100), "");
  assert.equal(nearest(55, 0), "");
  let saved = "";
  const io = {
    now,
    city: "新竹",
    setCity: (v) => {
      saved = v;
    },
  };
  const ev = {
    type: "message",
    message: { type: "location", latitude: 25.019, longitude: 121.54, address: "private" },
  };
  const reply = JSON.stringify(await respond(ev, {}, {}, io));
  assert.match(reply, /大安區/);
  assert.doesNotMatch(reply, /25\.019|121\.54|private/);
  assert.equal(saved, "");
  assert.equal(weatherRequest({}, "高雄明天天氣", io).city, "高雄");
  assert.equal(weatherRequest({}, "我的天氣", io).city, "新竹");
  assert.equal(saved, "");
  weatherRequest({}, "天氣設為臺南市", io);
  assert.equal(saved, "台南");
  assert.notEqual(weatherUrl("台南"), weatherUrl());
  weatherRequest({}, "清除地點", io);
  assert.equal(saved, "");
});
test("preferences survive chat expiry, opt out on unfollow, no IDs or conversation in signed lookup", async () => {
  const db = fixture();
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "mock", MORNING_KEY: secret };
  const uid = "test-user-id";
  const send = (t, id, type = "message") =>
    handle(
      {
        type,
        webhookEventId: id,
        source: { type: "user", userId: uid },
        replyToken: "fake",
        message: { type: "text", text: t },
      },
      env,
      db,
      async () => new Response("{}"),
      now,
    );
  await send("天氣設為高雄", "one");
  prune(db, now.valueOf() + 86400001);
  const id = await cityKey(secret, uid);
  assert.equal(loadPref(db, id).city, "高雄");
  assert.equal(loadPref(db, await cityKey(secret, "another")).city, "台北");
  const fetcher = async (u, opts) => {
    assert.doesNotMatch(JSON.stringify(opts), /test-user-id|高雄/);
    assert.equal(await readRequest(new Request(u, opts), "wrong", now.valueOf()), "");
    assert.equal(await readRequest(new Request(u, opts), secret, now.valueOf() + 62000), "");
    assert.equal(
      await readRequest(new Request(u, { ...opts, body: opts.body + "!" }), secret, now.valueOf()),
      "",
    );
    const key = await readRequest(new Request(u, opts), secret, now.valueOf());
    assert.equal(key, id);
    return Response.json(loadPref(db, key));
  };
  assert.deepEqual(await readRemote("https://example.com", secret, uid, fetcher, now.valueOf()), {
    city: "高雄",
    paused: false,
  });
  await send("暫停早報", "two");
  assert.equal(loadPref(db, id).paused, true);
  await send("恢復早報", "three");
  assert.equal(loadPref(db, id).paused, false);
  await send("", "four", "unfollow");
  assert.deepEqual(loadPref(db, id), { city: "台北", paused: true });
  assert.doesNotMatch(JSON.stringify(db("SELECT * FROM preferences")), /test-user-id/);
});
test("weather heads the message, a second person only gets local weather, even on holidays", async () => {
  const d = dateInTaipei(now);
  const io = {
    fetch: async (url) =>
      Response.json({
        daily: {
          time: [d],
          temperature_2m_min: [15],
          temperature_2m_max: [25],
          precipitation_probability_max: [70],
          weather_code: [80],
        },
        hourly: {
          time: Array.from({ length: 24 }, (_, i) => d + "T" + String(i).padStart(2, "0") + ":00"),
          precipitation_probability: Array.from({ length: 24 }, (_, i) => i),
        },
      }),
  };
  const [a] = await digest(d, {}, io),
    [b] = await digest(d, { CITY: "吉隆坡", WEATHER_ONLY: true }, io);
  assert.match(a.altText, /^台北/);
  assert.match(a.altText, /行憲/);
  assert.match(b.altText, /^吉隆坡/);
  assert.match(b.altText, /70%.*分時預報不完整/);
  assert.doesNotMatch(JSON.stringify(b), /早上|中午|傍晚/);
  assert.doesNotMatch(JSON.stringify(b), /台大|行憲|紀念/);
});
test("two distinct retry keys, capped even on a 500 message account", async () => {
  const keys = [];
  let used = 0;
  const env = {
    LINE_CHANNEL_ACCESS_TOKEN: "mock",
    YOUR_LINE_USER_ID: "U" + "f".repeat(32),
    PUSH_MODE: "daily",
    ACTION: "scheduled",
  };
  const fetch = async (u, opts) => {
    if (u.includes("open-meteo")) return forecastSample();
    if (u.endsWith("/info")) return Response.json({ displayName: "小雲" });
    if (u.endsWith("/quota")) return Response.json({ type: "limited", value: 500 });
    if (u.endsWith("/consumption")) return Response.json({ totalUsage: used });
    if (u.endsWith("/push")) {
      keys.push(opts.headers["X-Line-Retry-Key"]);
      return Response.json({ sentMessages: [{ id: "stub" }] });
    }
    return Response.json({});
  };
  const primary = { uid: env.YOUR_LINE_USER_ID, slot: "owner", mode: "daily" };
  const guest = { uid: "U" + "c".repeat(32), slot: "guest", mode: "daily" };
  const send = morningBatch(env, { fetch }, now);
  assert.equal(await send(primary, () => true), "accepted");
  assert.equal(await send(guest, () => true), "accepted");
  assert.notEqual(keys[0], keys[1]);
  used = 95;
  assert.equal(await morningBatch(env, { fetch }, now)(primary, () => true), "quota-guard");
  assert.equal(keys.length, 2);
});
test("weather follow-ups use the selected city and fresh forecast, then drop the topic", async () => {
  const state = {};
  const weather = async (url) => {
    assert.equal(url, weatherUrl("台南"));
    return Response.json({
      daily: {
        time: ["2026-12-25", "2026-12-26"],
        temperature_2m_min: [13, 14],
        temperature_2m_max: [18, 19],
        precipitation_probability_max: [90, 60],
        weather_code: [61, 80],
      },
    });
  };
  const ask = async (t, flag) =>
    JSON.stringify(
      await respond(
        { type: "message", message: { type: "text", text: t } },
        state,
        {},
        { now, city: "台南", morningToday: flag, fetch: weather },
      ),
    );
  assert.match(await ask("那明天呢？", true), /台南 12\/26/);
  assert.match(await ask("要帶傘嗎", false), /台南 12\/26/);
  await ask("紙箱", false);
  assert.doesNotMatch(await ask("那明天呢？", false), /台南 12\/26/);
  assert.match(await ask("今天有需要穿外套嗎？", true), /13–18°C/);
});

test("after an unrelated reply the morning digest no longer overrides the conversation", async () => {
  const state = {};
  let queries = 0;
  const ask = (text) =>
    respond(
      { type: "message", message: { type: "text", text } },
      state,
      {},
      {
        city: "台北",
        now,
        morningToday: true,
        fetch: async () => {
          queries++;
          return new Response("", { status: 503 });
        },
      },
    );
  await ask("紙箱");
  await ask("那明天呢？");
  assert.equal(queries, 0);
  assert.match(JSON.stringify(await ask("後天天氣")), /今天和明天/);
  assert.equal(queries, 0);
});
