import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import worker, { Inbox } from "../src/worker.mjs";
import { checkWeather } from "../src/check.mjs";
import { forecastSample } from "./weather-fixture.mjs";
import { dateInTaipei } from "../src/calendar.mjs";
import { configureSchedule, readRemote } from "../src/preferences.mjs";

test("signed webhook from invitation to threaded replies, non-delivery readback and revocation", async (t) => {
  const conn = new DatabaseSync(":memory:");
  t.after(() => conn.close());
  const owner = "U" + "a".repeat(32),
    guest = "U" + "b".repeat(32),
    other = "U" + "c".repeat(32);
  const cfg = {
    MORNING_KEY: "sample shared",
    LINE_CHANNEL_SECRET: "fixture",
    LINE_CHANNEL_ACCESS_TOKEN: "fake",
    DELIVERY_SEAL: btoa("a".repeat(32)),
    CHAT_ROSTER: "on",
    OWNER_DISTRICT: "大同區",
    GUEST_DISTRICT: "松山區",
  };
  const pusher = {
    MORNING_ORIGIN: "https://example.com",
    MORNING_KEY: cfg.MORNING_KEY,
    PAIR_AT_SETUP: "on",
    YOUR_LINE_USER_ID: owner,
    PUSH_MODE: "daily",
    ROSTER_CHECK: "primary\nvisitor",
    GUEST_INVITE: "122334",
  };
  const store = {
    sql: { exec: (q, ...args) => ({ toArray: () => conn.prepare(q).all(...args) }) },
    transactionSync: (fn) => fn(),
    getAlarm: async () => 1,
  };
  const box = new Inbox({ storage: store }, cfg);
  const bindings = {
    ...cfg,
    INBOX: { idFromName: (s) => s, get: () => ({ fetch: (url, opts) => box.fetch(new Request(url, opts)) }) },
  };
  let pending = [];
  const local = async (url, opts) => {
    const result = await worker.fetch(new Request(url, opts), bindings, {
      waitUntil: (p) => pending.push(p),
    });
    await Promise.all(pending);
    pending = [];
    return result;
  };
  const actual = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.endsWith("/profile/" + guest)) return Response.json({ userId: guest, displayName: "visitor" });
    assert.equal(url, "https://api.line.me/v2/bot/message/reply");
    actual.push(JSON.parse(opts.body));
    return Response.json({});
  });
  const send = async (userId, text, token, auth = cfg.LINE_CHANNEL_SECRET) => {
    const body = JSON.stringify({
      events: [
        {
          type: "message",
          webhookEventId: token,
          source: { type: "user", userId },
          message: { type: "text", text },
          replyToken: token,
        },
      ],
    });
    const signature = createHmac("sha256", auth).update(body).digest("base64");
    return (
      await local("https://example.com/callback", {
        method: "POST",
        body,
        headers: { "X-Line-Signature": signature },
      })
    ).status;
  };
  const pref = (uid) => readRemote(pusher.MORNING_ORIGIN, cfg.MORNING_KEY, uid, local);
  const now = Date.now();
  await configureSchedule(pusher, local, now);
  assert.equal((await pref(owner)).ready, true);
  assert.equal((await pref(owner)).slot, "owner");
  assert.equal((await pref(guest)).slot, undefined);
  assert.equal((await pref(guest)).city, "台北");
  assert.equal((await pref(owner)).city, "大同區");
  assert.equal(await send(guest, "早報 122334", "forged", "wrong"), 401);
  assert.equal(await send(other, "白球", "skip"), 200);
  assert.equal(actual.length, 0);
  await send(guest, "早報 122334", "pair");
  await send(guest, "早報 122334", "pair");
  assert.equal((await pref(guest)).city, "松山區");
  await send(guest, "天氣設為新竹", "city");
  await send(guest, "白球", "play");
  await send(owner, "球往左滾", "owner");
  assert.equal((await pref(owner)).city, "大同區");
  assert.equal((await pref(guest)).city, "新竹");
  assert.equal((await pref(guest)).slot, "guest");
  assert.equal((await pref(guest)).ready, true);
  assert.deepEqual(
    actual.map((a) => a.replyToken),
    ["pair", "city", "play", "owner"],
  );
  assert.match(actual.at(-1).messages[0].text, /你手上/);
  assert.equal(
    actual.some((a) => a.to),
    false,
  );
  await configureSchedule({ ...pusher, GUEST_INVITE: "", ROSTER_CHECK: "primary" }, local, now + 1000);
  await send(guest, "白球", "disabled");
  assert.equal(actual.length, 4);
  assert.equal((await pref(guest)).slot, undefined);
});

test("a slow reply in one chat does not block another chat or reorder the same chat", async (t) => {
  const conn = new DatabaseSync(":memory:");
  t.after(() => conn.close());
  const store = {
    sql: { exec: (q, ...args) => ({ toArray: () => conn.prepare(q).all(...args) }) },
    getAlarm: async () => 1,
  };
  const inbox = new Inbox(
    { storage: store },
    { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "test" },
  );
  const release = Promise.withResolvers(),
    started = Promise.withResolvers();
  const replies = [];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const { replyToken } = JSON.parse(body);
    replies.push(replyToken);
    if (replyToken === "first") {
      started.resolve();
      await release.promise;
    }
    return Response.json({});
  });
  const send = (userId, replyToken) =>
    inbox.fetch(
      new Request("https://internal/event", {
        method: "POST",
        body: JSON.stringify({
          type: "message",
          source: { type: "user", userId },
          message: { type: "text", text: "白球" },
          replyToken,
          webhookEventId: replyToken,
        }),
      }),
    );
  const a = send("A", "first");
  await started.promise;
  const b = send("A", "second"),
    other = send("B", "other");
  let timer;
  try {
    await Promise.race([
      other,
      new Promise((resolve) => {
        timer = setTimeout(resolve, 750);
      }),
    ]);
    assert.deepEqual(replies, ["first", "other"]);
  } finally {
    clearTimeout(timer);
    release.resolve();
    await Promise.all([a, b, other]);
  }
  assert.deepEqual(replies, ["first", "other", "second"]);
});

test("the signed weather probe exercises the live Inbox and cannot deliver or read a roster", async (t) => {
  const env = {
    MORNING_KEY: "sample",
    AUDIO_BASE_URL: "https://example.com",
    MORNING_ORIGIN: "https://example.com",
    LINE_CHANNEL_ACCESS_TOKEN: "dummy",
  };
  const box = new Inbox({ storage: { sql: { exec: () => ({ toArray: () => [] }) } } }, env);
  box.db = () => assert.fail("no database access during a weather probe");
  env.INBOX = { idFromName: (id) => id, get: () => ({ fetch: (u, o) => box.fetch(new Request(u, o)) }) };
  let available = true;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.startsWith(env.MORNING_ORIGIN)) return worker.fetch(new Request(url, opts), env);
    calls.push(url);
    if (url.includes("cwa.gov.tw")) return new Response(null, { status: 503 });
    if (url.includes("open-meteo"))
      return available ? forecastSample(dateInTaipei(), true) : Response.json({});
    assert.equal(url, "https://api.line.me/v2/bot/message/validate/push");
    const body = JSON.parse(opts.body);
    assert.equal(body.to, undefined);
    assert.equal(body.messages[0].contents.type, "carousel");
    const [weather, calendar] = body.messages[0].contents.contents;
    assert.match(JSON.stringify(weather), /brief\/dawn\/(rain|weather)\.png/);
    assert.match(JSON.stringify(calendar), /brief\/dawn\/diary\.png/);
    if (env.GUEST_DISTRICT) {
      const [main, other] = body.messages;
      assert.match(main.altText, /^台北・內湖區/);
      assert.equal(other.contents.type, "bubble");
      assert.match(other.altText, /^台北・萬華區/);
      assert.doesNotMatch(JSON.stringify(other), /內湖區|日曆|diary|台大/);
    }
    return Response.json({});
  });
  await assert.rejects(checkWeather({ ...env, MORNING_KEY: "invalid" }));
  assert.equal(calls.length, 0);
  assert.equal(await checkWeather(env), "Open-Meteo");
  assert.equal(calls.length, 3);
  available = false;
  await assert.rejects(checkWeather(env));
  assert.equal(calls.length, 5);
  available = true;
  env.OWNER_DISTRICT = "內湖區";
  env.GUEST_DISTRICT = "萬華區";
  assert.equal(await checkWeather(env), "Open-Meteo / Open-Meteo");
  assert.equal(calls.length, 10);
});
