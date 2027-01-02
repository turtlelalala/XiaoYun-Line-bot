import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handle, tables } from "../src/line.mjs";
import { cityKey, setPaused } from "../src/preferences.mjs";
import { register, scheduleTable, enrol } from "../src/schedule.mjs";
import { visit, nextTime } from "../src/visits.mjs";
import { confirmSpoken } from "../src/speech.mjs";
import { conversationAt, history } from "../src/character.mjs";

const start = Date.parse("2027-02-01T01:00:00+08:00");
const day = 86400000;
const owner = "U" + "a".repeat(32),
  guest = "U" + "b".repeat(32);

async function room() {
  const conn = new DatabaseSync(":memory:");
  const db = (sql, ...args) => conn.prepare(sql).all(...args);
  tables(db);
  scheduleTable(db);
  const tag = await cityKey("key", owner);
  const pushes = [],
    queries = [],
    calls = [],
    replies = [];
  const env = {
    MORNING_KEY: "key",
    LINE_CHANNEL_SECRET: "test",
    LINE_CHANNEL_ACCESS_TOKEN: "test",
    DELIVERY_SEAL: btoa("t".repeat(32)),
    CHAT_ROSTER: "on",
    OWNER_VISITS: "on",
    OWNER_PERSON: "小海",
    OPENAI_API_KEY: "mock",
    OPENAI_MODE: "sol-low",
    OPENAI_GRANT_UNTIL: "2030-03-01T08:00:00Z",
    FREE_AI: "on",
    AI: {
      run: async (_, data) => {
        calls.push(data.messages);
        return { response: "這邊還有第" + calls.length + "顆。" };
      },
    },
  };
  register(db, { owner: tag, guest: await cityKey("key", guest), mode: "daily", time: start });
  await enrol(db, env, tag, owner, false);
  const services = {
    usage: 0,
    news: "",
    random: () => 0.8,
    fetch: async (url, req) => {
      if (url.startsWith("https://news.google.com/")) {
        queries.push(new URL(url).searchParams.get("q"));
        return new Response(services.news);
      }
      if (url.endsWith("/info")) return Response.json({ displayName: "小雲" });
      if (url.endsWith("/quota")) return Response.json({ type: "limited", value: 200 });
      if (url.endsWith("/consumption")) return Response.json({ totalUsage: services.usage });
      if (url.endsWith("/reply")) {
        replies.push(JSON.parse(req.body).messages[0].text);
        return new Response("{}");
      }
      if (url.endsWith("/push")) {
        pushes.push({ ...JSON.parse(req.body), key: req.headers["X-Line-Retry-Key"] });
        return Response.json({ sentMessages: [{ id: "ok" }] });
      }
      assert.fail("unexpected provider");
    },
  };
  const say = (text, now = start, userId = owner, type = "message") =>
    handle(
      {
        type,
        message: { type: "text", text },
        source: { type: "user", userId },
        replyToken: "test",
        webhookEventId: crypto.randomUUID(),
      },
      env,
      db,
      services.fetch,
      new Date(now),
    );
  const tick = (at) => visit(db, env, services, new Date(at));
  return { db, env, tag, services, say, tick, pushes, queries, calls, replies };
}

test("all hours are possible after at least one day, never a second push without a new message", async () => {
  assert.equal(
    nextTime(start, () => 0),
    start + day,
  );
  assert.ok(nextTime(start, () => 0.99999) < start + 2 * day);
  const { tick, say, pushes, db, calls, queries } = await room();
  await tick(start);
  await tick(start + day - 1);
  await say("紙箱", start + day);
  await say("玩球", start + day * 2, guest);
  await tick(start + day * 2 - 1);
  assert.equal(calls.length, 0);
  await Promise.all([tick(start + day * 3), tick(start + day * 3)]);
  await tick(start + day * 5);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].to, owner);
  assert.equal(pushes[0].notificationDisabled, true);
  assert.match(pushes[0].key, /^[a-f0-9-]{36}$/);
  assert.equal(calls.length, 1);
  assert.equal(queries.length, 0);
  assert.doesNotMatch(JSON.stringify(calls), /小海|白球夾|腳跟臉進去|mock/);
  assert.equal(db("SELECT * FROM meter WHERE id LIKE 'backup:%'").length, 0);
  const state = JSON.parse(db("SELECT data FROM sessions ORDER BY until_ms DESC")[0].data);
  assert.deepEqual(history(state), [{ role: "assistant", content: pushes[0].messages[0].text }]);
  const later = conversationAt(state, "真的嗎", start + day * 3 + 3600000);
  assert.equal(later.turns.length, 0);
  assert.equal(history(later)[0].content, "【舊對話 2027-02-04 01:00】" + pushes[0].messages[0].text);
  assert.deepEqual(history(conversationAt(state, "上次呢", start + day * 4)), []);
});

test("opt-out survives ordinary chat. Guests can't switch it back on. Voice settings need confirmation", async () => {
  const { say, tick, replies, pushes } = await room();
  await say("暫停主動找我");
  assert.match(replies.at(-1), /暫停/);
  await say("玩球");
  await say("主動找我", start, guest);
  await tick(start + day * 2);
  assert.equal(pushes.length, 0);
  assert.equal(confirmSpoken("主動找我")[0], "主動找我");
  await say("主動找我", start + day * 2);
  await tick(start + day * 4);
  assert.equal(pushes.length, 1);
});

test("no delivery when blocked, paused, withdrawn, out of free allowance, disabled or busy", async () => {
  for (const scenario of ["unfollow", "unsend", "pause", "quota", "off", "busy", "forget", "free"]) {
    const { say, tick, env, db, tag, pushes, services, calls } = await room();
    await say("小雲狀態");
    if (scenario === "unfollow" || scenario === "unsend") await say("", start, owner, scenario);
    if (scenario === "pause") setPaused(db, tag, true);
    if (scenario === "quota") services.usage = 85;
    if (scenario === "off") env.OWNER_VISITS = "off";
    if (scenario === "free") env.FREE_AI = "off";
    if (scenario === "busy") services.busy = () => true;
    if (scenario === "forget") await say("忘掉剛才");
    await tick(start + day * 2);
    assert.equal(pushes.length, 0, scenario);
    assert.equal(calls.length, 0, scenario);
  }
});

test("a change of owner cannot silently inherit the private topic or chat opt-in", async () => {
  const { env, tick, say, pushes, db, calls } = await room();
  await say("紙箱");
  const replacement = await cityKey("key", guest);
  register(db, { owner: replacement, guest: "", mode: "daily", time: start + 1000 });
  await enrol(db, env, replacement, guest, false);
  await say("主動找我", start + 2000, guest);
  await tick(start + 3 * day);
  assert.equal(calls.length, 0);
  assert.equal(pushes.length, 0);
});

test("the clock can run without a feed, a paid model or a last-minute duplicate", async () => {
  const { tick, services, queries, pushes, env, db, say } = await room();
  services.random = () => 0;
  env.AI.run = async () => ({ response: "外面那片葉子有動。" });
  await say("紙箱");
  await tick(start + day * 2);
  assert.equal(queries.length, 1);
  assert.equal(pushes[0].messages[0].quickReply, undefined);
  assert.equal(db("SELECT * FROM meter WHERE id LIKE 'usd:%'").length, 0);
  await tick(start + day * 10);
  assert.equal(pushes.length, 1);
});

test("monthly reservation is separate from the daily digest, and capped across resets", async () => {
  const { tick, say, pushes, calls } = await room();
  for (let i = 0; i < 10; i++) {
    const t = start + 2 * day * i;
    await say("忘掉剛才", t);
    await say("紙箱", t);
    await tick(t + 2 * day);
  }
  assert.equal(pushes.length, 8);
  assert.equal(calls.length, 8);
  assert.equal(new Set(pushes.map((p) => p.key)).size, 8);
  const march = Date.parse("2027-03-01T13:00:00+08:00");
  await say("紙箱", march);
  await tick(march + day * 2);
  assert.equal(pushes.length, 9);
  assert.equal(pushes.at(-1).notificationDisabled, false);
});

test("a new message during inference wins, and a missing or repetitive opener stays silent", async () => {
  const { env, tick, say, pushes } = await room();
  await say("紙箱");
  env.AI.run = async () => {
    await say("餵小雲", start + day * 2);
    return { response: "快來看。" };
  };
  await tick(start + day * 2);
  assert.equal(pushes.length, 0);
  env.AI.run = async () => ({ response: "我在聽，你繼續說。" });
  await tick(start + day * 4);
  assert.equal(pushes.length, 0);
  env.AI.run = async () => ({ response: "這個會動耶。" });
  for (const n of [5, 8]) {
    await say("餵小雲", start + day * n);
    await tick(start + day * (n + 2));
  }
  assert.equal(pushes.length, 1);
});

test("only recent matching sports headlines with a trusted source become clickable context", async () => {
  const { tick, say, pushes, services, queries, calls, db } = await room();
  const item = (title, time, host = "www.cna.com.tw") =>
    "<item><title>" +
    title +
    '</title><link>https://news.google.com/rss/articles/abcd</link><source url="https://' +
    host +
    '">新聞</source><pubDate>' +
    new Date(time).toUTCString() +
    "</pubDate></item>";
  services.news =
    item("小海打桌球舊聞", start - 1e5) +
    item("小海桌球明日", start + 3 * day) +
    item("小海桌球廣告", start + day, "example.com") +
    item("別人打桌球", start + day) +
    item("小海打桌球晉級", start + day);
  services.random = () => 0;
  await say("玩球");
  await tick(start + day * 2);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /小海/);
  assert.doesNotMatch(queries[0], /玩球/);
  assert.doesNotMatch(JSON.stringify(calls), /小海|晉級|舊聞/);
  const message = pushes[0].messages[0];
  assert.match(message.text, /02.02.*晉級/);
  assert.doesNotMatch(message.text, /舊聞|明日|廣告|別人/);
  assert.match(message.quickReply.items[0].action.uri, /^https:\/\/news\.google\.com\//);
  assert.match(db("SELECT data FROM sessions")[0].data, /晉級/);
});
