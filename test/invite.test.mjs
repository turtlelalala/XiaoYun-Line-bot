import { forecastSample } from "./weather-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { tables, handle } from "../src/line.mjs";
import { register, scheduleTable, deliverMorning } from "../src/schedule.mjs";
import { loadPref, configureSchedule, scheduleRequest, cityKey } from "../src/preferences.mjs";
const primary = "U" + "1".repeat(32),
  guest = "U" + "2".repeat(32),
  third = "U" + "3".repeat(32);
const instant = new Date("2026-12-24T11:00:00Z"),
  t = instant.valueOf();
const env = {
  LINE_CHANNEL_SECRET: "test",
  LINE_CHANNEL_ACCESS_TOKEN: "test",
  MORNING_KEY: "local-fixture",
  DELIVERY_SEAL: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
  CHAT_ROSTER: "on",
};
const options = {
  MORNING_KEY: env.MORNING_KEY,
  MORNING_ORIGIN: "https://example.com",
  YOUR_LINE_USER_ID: primary,
  GUEST_INVITE: "334455",
  ROSTER_CHECK: "test owner\nTest guest",
  PUSH_MODE: "daily",
  PAIR_AT_SETUP: "on",
};
async function fixture(settings = env) {
  const conn = new DatabaseSync(":memory:");
  const db = (s, ...args) => conn.prepare(s).all(...args);
  tables(db);
  scheduleTable(db);
  const sync = async (overrides = {}, time = t) =>
    configureSchedule(
      { ...options, ...overrides },
      async (url, req) => {
        assert.ok(
          !req.body.includes(primary) &&
            !req.body.includes(guest) &&
            !req.body.includes("Test guest") &&
            !req.body.includes("334455"),
        );
        const parse = (opts = req, when = time) =>
          scheduleRequest(new Request(url, opts), env.MORNING_KEY, when, env.DELIVERY_SEAL);
        assert.equal(await parse({ ...req, body: req.body + "x" }), null);
        assert.equal(await parse(req, time + 65000), null);
        const roster = await parse();
        assert.ok(roster);
        register(db, roster);
        return new Response(null, { status: 204 });
      },
      time,
    );
  await sync();
  const replies = [],
    pushes = [];
  const fetch = async (url, req) => {
    if (url.includes("/profile/")) {
      const userId = url.split("/").pop();
      return Response.json({ userId, displayName: userId === guest ? "Test guest" : "Another profile" });
    }
    if (url.endsWith("/reply")) replies.push(JSON.parse(req.body));
    if (url.includes("open-meteo")) return forecastSample();
    if (url.endsWith("/info")) return Response.json({ displayName: "小雲" });
    if (url.endsWith("/quota")) return Response.json({ type: "limited", value: 500 });
    if (url.endsWith("/consumption")) return Response.json({ totalUsage: 0 });
    if (url.endsWith("/push")) {
      pushes.push(JSON.parse(req.body));
      return Response.json({ sentMessages: [{ id: "stub" }] });
    }
    return Response.json({});
  };
  const say = (userId, text, when = instant, eventId = crypto.randomUUID(), kind = "message") =>
    handle(
      {
        type: kind,
        source: { type: "user", userId },
        webhookEventId: eventId,
        replyToken: "reply",
        message: { type: "text", text },
      },
      settings,
      db,
      fetch,
      when,
    );
  return { db, say, sync, replies, pushes, fetch };
}
test("invitation requires the one-to-one event, expected profile and correct code. No AI or unrelated replies", async () => {
  const { db, say, replies, sync } = await fixture();
  assert.equal(await say(third, "嗨"), "ignored");
  assert.equal(await say(third, "早報334455"), "ignored");
  assert.equal(await say(guest, "早報 123456"), "ignored");
  assert.equal(replies.length, 0);
  assert.equal(await say(guest, "早報 ３３４４５５", instant, "id"), "replied");
  assert.match(replies[0].messages[0].text, /台北.*天氣/);
  assert.equal(await say(guest, "早報 ３３４４５５", instant, "id"), "duplicate");
  assert.equal(await say(guest, "早報334455"), "replied");
  assert.doesNotMatch(JSON.stringify(replies), /334455/);
  assert.equal(await say(third, "早報334455"), "ignored");
  await sync({}, t + 3);
  assert.equal(await say(guest, "天氣設為高雄"), "replied");
  assert.equal(loadPref(db, await cityKey(env.MORNING_KEY, guest)).city, "高雄");
  assert.equal(loadPref(db, await cityKey(env.MORNING_KEY, primary)).city, "台北");
  for (const table of ["sessions", "delivery", "invitations", "preferences", "receipts"]) {
    const stored = JSON.stringify(db("SELECT * FROM " + table));
    assert.ok(
      !stored.includes(primary) &&
        !stored.includes(guest) &&
        !stored.includes("Test guest") &&
        !stored.includes("334455"),
    );
  }
  await sync({ GUEST_INVITE: "776699" }, t + 4);
  assert.equal(await say(guest, "早報 334455"), "ignored");
  assert.equal(await say(guest, "早報 776699"), "replied");
});
test("owner bootstraps without a new message, guest receives weather only and can stop independently", async () => {
  const { db, say, sync, fetch, pushes } = await fixture();
  const tomorrow = new Date("2026-12-25T00:17:00Z");
  await say(guest, "早報334455");
  await deliverMorning(db, env, { fetch }, tomorrow);
  await deliverMorning(db, env, { fetch }, tomorrow);
  assert.deepEqual(
    pushes.map((m) => m.to),
    [primary, guest],
  );
  assert.match(JSON.stringify(pushes[0].messages), /行憲/);
  assert.doesNotMatch(JSON.stringify(pushes[1]), /行憲|台大|紀念日/);
  await say(guest, "暫停早報", tomorrow);
  await sync({}, tomorrow.valueOf() + 10);
  await deliverMorning(db, env, { fetch }, new Date(tomorrow.valueOf() + 86400000));
  assert.deepEqual(
    pushes.map((m) => m.to),
    [primary, guest, primary],
  );
  await say(guest, "恢復早報", tomorrow);
  await say(primary, "暫停早報", tomorrow);
  await sync({}, tomorrow.valueOf() + 15);
  await deliverMorning(db, env, { fetch }, new Date(tomorrow.valueOf() + 2 * 86400000));
  assert.deepEqual(
    pushes.map((m) => m.to),
    [primary, guest, primary, guest],
  );
});
test("repeated setup never extends an invitation and a withdrawn slot stays private", async () => {
  const { say, sync } = await fixture();
  await sync({}, t + 29 * 86400000);
  assert.equal(await say(guest, "早報334455", new Date(t + 31 * 86400000)), "ignored");
  await sync({ GUEST_INVITE: "", ROSTER_CHECK: "test owner" }, t + 32 * 86400000);
  assert.equal(await say(guest, "早報334455", new Date(t + 32 * 86400000)), "ignored");
  assert.equal(await say(primary, "白球"), "replied");
});
test("a problem with the first delivery cannot block the other recipient or duplicate a later success", async () => {
  const { db, say, fetch, pushes } = await fixture();
  await say(guest, "早報334455");
  const tomorrow = new Date("2026-12-25T00:17:00Z");
  const partial = async (url, req) =>
    url.endsWith("/push") && JSON.parse(req.body).to === primary
      ? new Response(null, { status: 503 })
      : fetch(url, req);
  await assert.rejects(deliverMorning(db, env, { fetch: partial }, tomorrow));
  assert.deepEqual(
    pushes.map((m) => m.to),
    [guest],
  );
  await deliverMorning(db, env, { fetch }, tomorrow);
  assert.deepEqual(
    pushes.map((m) => m.to),
    [guest, primary],
  );
});
test("pausing while the forecast loads prevents delivery even after a tick started", async () => {
  const { db, say, fetch, pushes } = await fixture();
  const tomorrow = new Date("2026-12-25T00:17:00Z");
  const pause = async (url, req) => {
    if (url.includes("open-meteo")) await say(primary, "暫停早報", tomorrow);
    return fetch(url, req);
  };
  await deliverMorning(db, env, { fetch: pause }, tomorrow);
  assert.equal(pushes.length, 0);
});

test("per-recipient districts apply on pairing, in chat and on delivery without changing a saved city", async () => {
  const cfg = { ...env, OWNER_DISTRICT: "士林區", GUEST_DISTRICT: "南港區" };
  const { db, say, replies, pushes, fetch } = await fixture(cfg);
  const morning = new Date("2026-12-25T00:17:00Z");
  await say(guest, "早報334455");
  assert.match(replies.at(-1).messages[0].text, /南港區/);
  await say(guest, "暫停早報");
  await say(guest, "恢復早報");
  await say(primary, "台北天氣", morning);
  assert.match(replies.at(-1).messages[0].altText, /^台北・士林區/);
  await say(guest, "台大天氣", morning);
  assert.match(replies.at(-1).messages[0].altText, /^台北・大安區/);
  await say(guest, "我的天氣", morning);
  assert.match(replies.at(-1).messages[0].altText, /^台北・南港區/);

  await deliverMorning(db, cfg, { fetch }, morning);
  assert.deepEqual(pushes.map((m) => m.to), [primary, guest]);
  assert.match(pushes[0].messages[0].altText, /^台北・士林區/);
  assert.match(pushes[1].messages[0].altText, /^台北・南港區/);
  assert.doesNotMatch(JSON.stringify(pushes[1]), /士林區|行憲|日曆|台大|紀念日/);

  await say(guest, "天氣設為新竹", morning);
  await say(guest, "更換城市", morning);
  assert.match(replies.at(-1).messages[0].text, /現在看新竹/);
  await say(guest, "清除地點", morning);
  assert.match(replies.at(-1).messages[0].text, /南港區/);
  await say(guest, "我的天氣", morning);
  assert.match(replies.at(-1).messages[0].altText, /^台北・南港區/);
});
