import { forecastSample } from "./weather-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { scheduleTable, enrol, register, deliverMorning } from "../src/schedule.mjs";
import { cityKey, configureSchedule, scheduleRequest, savePref } from "../src/preferences.mjs";
import { handle, tables } from "../src/line.mjs";
const env = {
  LINE_CHANNEL_ACCESS_TOKEN: "mock",
  LINE_CHANNEL_SECRET: "local",
  MORNING_KEY: "unit-test",
  MORNING_ORIGIN: "https://example.com",
  DELIVERY_SEAL: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))),
};
const primary = "U" + "1".repeat(32),
  guest = "U" + "2".repeat(32),
  stranger = "U" + "3".repeat(32);
const now = new Date("2026-12-25T00:17:00Z");
function store() {
  const conn = new DatabaseSync(":memory:");
  const db = (sql, ...args) => conn.prepare(sql).all(...args);
  tables(db);
  scheduleTable(db);
  return db;
}
async function sync(db, mode = "daily", time = now.valueOf()) {
  const opts = { ...env, YOUR_LINE_USER_ID: primary, SECOND_LINE_USER_ID: guest, PUSH_MODE: mode };
  await configureSchedule(
    opts,
    async (url, config) => {
      assert.equal(url, "https://example.com/schedule");
      assert.ok(!config.body.includes(primary) && !config.body.includes(guest));
      assert.equal(await scheduleRequest(new Request(url, config), "wrong", time), null);
      assert.equal(await scheduleRequest(new Request(url, config), env.MORNING_KEY, time + 70000), null);
      const roster = await scheduleRequest(new Request(url, config), env.MORNING_KEY, time);
      assert.ok(roster);
      register(db, roster);
      return new Response(null, { status: 204 });
    },
    time,
  );
}
function mock() {
  const pushes = [];
  return {
    pushes,
    fetch: async (u, opts) => {
      if (u.includes("open-meteo")) return forecastSample();
      if (u.endsWith("/info")) return Response.json({ displayName: "小雲" });
      if (u.endsWith("/quota")) return Response.json({ type: "limited", value: 500 });
      if (u.endsWith("/consumption")) return Response.json({ totalUsage: 0 });
      if (u.endsWith("/push")) {
        pushes.push(JSON.parse(opts.body));
        return Response.json({ sentMessages: [{ id: "stub" }] });
      }
      return Response.json({});
    },
  };
}
test("private daily roster binds only approved webhooks. Daily fallback can tell when primary sent", async () => {
  const db = store(),
    io = mock();
  await sync(db);
  await deliverMorning(db, env, io, now);
  assert.equal(io.pushes.length, 0);
  const say = (userId, content) =>
    handle(
      {
        type: "message",
        source: { type: "user", userId },
        message: { type: "text", text: content },
        replyToken: "stub",
        webhookEventId: crypto.randomUUID(),
      },
      env,
      db,
      io.fetch,
      now,
    );
  for (const user of [primary, guest, stranger]) await say(user, "天氣設為台中");
  const rows = db("SELECT * FROM delivery");
  assert.equal(rows.length, 2);
  assert.ok(!JSON.stringify(rows).includes(primary));
  assert.ok(rows.every((row) => row.sealed));
  await sync(db, "daily", now.valueOf() + 1);
  await deliverMorning(db, env, io, now);
  await deliverMorning(db, env, io, now);
  assert.deepEqual(
    io.pushes.map((m) => m.to),
    [primary, guest],
  );
  assert.match(JSON.stringify(io.pushes[0].messages), /行憲/);
  assert.doesNotMatch(JSON.stringify(io.pushes[1].messages), /行憲/);
  assert.ok(db("SELECT * FROM delivery").every((r) => r.sent === "2026-12-25"));
  await say(primary, "暫停早報");
  assert.equal(db("SELECT sealed FROM delivery WHERE slot='owner'")[0].sealed, null);
  await say(guest, "暫停早報");
  await deliverMorning(db, env, io, new Date(now.valueOf() + 86400000));
  assert.equal(io.pushes.length, 2);
  await say(primary, "恢復早報");
  await deliverMorning(db, env, io, new Date(now.valueOf() + 86400000));
  assert.equal(io.pushes.length, 3);
});
test("a stale manifest cannot reactivate a revoked slot, and changing a recipient clears old bindings", async () => {
  const db = store(),
    io = mock();
  await sync(db);
  const tag = await cityKey(env.MORNING_KEY, primary);
  await enrol(db, env, tag, primary, false);
  await sync(db, "off", now.valueOf() + 2);
  await sync(db, "daily", now.valueOf() + 1);
  await deliverMorning(db, env, io, now);
  assert.equal(io.pushes.length, 0);
  register(db, {
    owner: await cityKey(env.MORNING_KEY, stranger),
    guest: "",
    time: now.valueOf() + 3,
    mode: "daily",
  });
  assert.equal(db("SELECT * FROM delivery").length, 1);
  assert.equal(db("SELECT * FROM delivery")[0].sealed, null);
});
