import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { charge, handle, tables, prune } from "../src/line.mjs";
import worker from "../src/worker.mjs";
import { respond } from "../src/respond.mjs";
import { sounds } from "../src/media.mjs";
import { apiInput, generate, queryOnly, publicSearch } from "../src/voice.mjs";

const instant = new Date("2026-12-19T13:23Z");
const env = {
  CAT_BIRTHDAY: "2024-07-21",
  LINE_CHANNEL_SECRET: "test",
  LINE_CHANNEL_ACCESS_TOKEN: "test",
  AUDIO_BASE_URL: "https://example.com",
};
const event = (text, id = "eve", uid = "A") => ({
  type: "message",
  webhookEventId: id,
  replyToken: "mock",
  source: { type: "user", userId: uid },
  message: { type: "text", text },
});
function database() {
  const conn = new DatabaseSync(":memory:");
  const db = (stmt, ...args) => conn.prepare(stmt).all(...args);
  tables(db);
  return db;
}
const say = (str, state = {}, extra = {}) => respond(event(str), state, env, { now: instant, ...extra });
test("LINE signature, empty verification, removed public memory paths", async () => {
  const raw = '{"events":[]}';
  const sig = createHmac("sha256", env.LINE_CHANNEL_SECRET).update(raw).digest("base64");
  const post = (signature, body = raw) =>
    worker.fetch(
      new Request("https://example.com/callback", {
        method: "POST",
        body,
        headers: { "X-Line-Signature": signature },
      }),
      env,
      {},
    );
  assert.equal((await post(sig)).status, 200);
  assert.equal((await post(sig, raw + " ")).status, 401);
  assert.equal((await post("bad")).status, 401);
  for (const path of ["/memory_status", "/clear_memory/foo"])
    assert.equal((await worker.fetch(new Request("https://example.com" + path), env)).status, 404);
});
test("user separation, redelivery, ignore groups, forget and unsend", async () => {
  const db = database(),
    replies = [];
  const fetcher = async (url, req) => {
    assert.equal(url, "https://api.line.me/v2/bot/message/reply");
    replies.push(JSON.parse(req.body).messages[0]);
    return new Response("{}");
  };
  const send = (e) => handle(e, env, db, fetcher, instant);
  assert.equal(await send(event("白球")), "replied");
  assert.equal(await send(event("白球")), "duplicate");
  assert.equal(await send({ ...event("白球", "group"), source: { type: "group", userId: "A" } }), "ignored");
  assert.equal(
    await handle(event("白球", "hi"), { ...env, YOUR_LINE_USER_ID: "B" }, db, fetcher, instant),
    "ignored",
  );
  await send(event("球往左滾", "two", "B"));
  assert.match(replies[1].text, /你手上/);
  await send(event("球往左滾", "three"));
  await send(event("小雲狀態", "four"));
  assert.match(JSON.stringify(replies[3]), /玩了 1 局/);
  assert.equal(db("SELECT * FROM sessions").length, 2);
  await send(event("忘掉剛才", "five"));
  assert.equal(db("SELECT * FROM sessions").length, 1);
  await send({ ...event("", "six", "B"), type: "unsend" });
  assert.equal(db("SELECT * FROM sessions").length, 0);
  assert.equal(replies.length, 5);
  prune(db, instant.getTime() + 86400001);
  assert.equal(db("SELECT * FROM receipts").length, 0);
});
test("only eight turns, keeps play state and private voice across conversations", async () => {
  const state = {};
  for (let i = 0; i < 15; i++) await say("嗨" + i, state);
  assert.equal(state.turns.length, 8);
  assert.equal(state.turns[0][0], "嗨7");
  assert.equal((await say("餵小雲點心🐟 🍖", state))[0].type, "flex");
  await say("給你雞肉", state);
  assert.match((await say("給你雞肉", state))[0].text, /留一下/);
  assert.match(JSON.stringify(await say("小雲狀態喵？ฅ^•ﻌ•^ฅ", state)), /2 歲 4 個月/);
  assert.equal((await say("小雲的秘密/新發現 ✨", state))[0].type, "flex");
  assert.equal((await say("呼嚕"))[0].type, "audio");
  for (const name of Object.keys(sounds))
    assert.ok(readFileSync("static/audio/meows/" + name + ".m4a").length > 0);
});
test("dated Taipei forecasts, no stale data, calendar and bad dates", async () => {
  const fetch = async () =>
    Response.json({
      daily: {
        time: ["2026-12-20"],
        temperature_2m_min: [14],
        temperature_2m_max: [19],
        weather_code: [80],
        precipitation_probability_max: [70],
      },
    });
  assert.match(JSON.stringify(await say("明天要帶傘嗎", {}, { fetch })), /70%/);
  assert.match(JSON.stringify(await say("台北天氣", {}, { fetch })), /氣象署/);
  assert.match(JSON.stringify(await say("2026-12-25 放假嗎")), /行憲/);
  assert.match(JSON.stringify(await say("2026-02-30 放假嗎")), /找不到/);
});
test("no paid calls by default, credentials or expired window alone insufficient", async () => {
  for (const config of [
    {},
    { OPENAI_API_KEY: "mock" },
    { OPENAI_API_KEY: "mock", OPENAI_MODE: "grants", OPENAI_GRANT_UNTIL: "2001-12-31" },
  ]) {
    let calls = 0;
    await respond(event("你好"), {}, config, { fetch: () => calls++, reserve: () => calls++, now: instant });
    assert.equal(calls, 0);
  }
  const db = database();
  for (let i = 0; i < 5; i++) assert.equal(charge(db, "g", 6, 30, 1000), true);
  assert.equal(charge(db, "g", 1, 30, 1000), false);
  assert.equal(charge(db, "g", 50, 30, 1000), false);
  assert.equal(charge(db, "g", 1, NaN, 1000), false);
});
test("an active grant is owner-only, capped and put on cooldown after 429", async () => {
  const db = database(),
    requests = [];
  const cfg = { ...env, OPENAI_MODE: "grants", OPENAI_API_KEY: "mock", OPENAI_GRANT_UNTIL: "2099-01-01" };
  const fetch = async (u) => {
    requests.push(u);
    return u.includes("openai") ? new Response("", { status: 429 }) : new Response("{}");
  };
  const send = (e) => handle(e, cfg, db, fetch, instant);
  await send(event("你好", "a"));
  cfg.YOUR_LINE_USER_ID = "A";
  await send(event("你好", "b"));
  await send(event("你好", "c"));
  assert.deepEqual(
    requests.map((u) => new URL(u).hostname),
    ["api.line.me", "api.openai.com", "api.line.me", "api.line.me"],
  );
});
test("explicit web queries omit history, demand references and prevent obvious identifiers", async () => {
  const state = { turns: [["mysecret", "ans"]] };
  const req = apiInput("足球賽程", state, "2026-12-19", 20, true);
  assert.equal(req.store, false);
  assert.equal(req.tools[0].type, "web_search");
  assert.doesNotMatch(JSON.stringify(req), /mysecret/);
  for (const pattern of ["查一下 123456789", "幫我查 學號", "查詢 a@example.invalid"])
    assert.equal(queryOnly(pattern), "");
  const io = {
    reserve: () => true,
    fetch: async () =>
      Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: "賽程",
                annotations: [{ type: "url_citation", url: "https://example.com/matches" }],
              },
            ],
          },
        ],
      }),
  };
  assert.match(
    await generate({
      t: "賽程",
      state,
      iso: "2026-12-19",
      hour: 9,
      search: true,
      io,
      env: { OPENAI_MODE: "grants", OPENAI_API_KEY: "mock", OPENAI_GRANT_UNTIL: "2099-01-01" },
    }),
    /https:\/\/example.com/,
  );
  assert.match(
    await publicSearch("最新消息", {
      async fetch() {
        if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
        return new Response(
          "<item><title>測試</title><link>https://news.google.com/items/1</link><pubDate>2026-12-12</pubDate></item>",
        );
      },
    }),
    /翻到這則/,
  );
});
test("failed reply never triggers a push", async () => {
  const calls = [];
  await assert.rejects(
    handle(
      event("白球"),
      env,
      database(),
      async (u) => {
        calls.push(u);
        return new Response("", { status: 400 });
      },
      instant,
    ),
  );
  assert.equal(calls.length, 1);
  assert.match(calls[0], /reply$/);
});
test("Workers AI completion and media are optional. No download in offline mode", async () => {
  const ai = { run: async () => ({ response: "（踏上來。）" }) };
  const m = await respond(event("你來了"), {}, { AI: ai, FREE_AI: "on" }, { now: instant });
  assert.match(m[0].text, /踏上/);
  let downloads = 0;
  for (const type of ["audio", "image"])
    await handle(
      { ...event(""), message: { id: "123", type } },
      env,
      database(),
      async (url) => {
        if (url.includes("api-data")) downloads++;
        return new Response("{}");
      },
      instant,
    );
  assert.equal(downloads, 0);
});
test("Taipei calendar accepts dates without year, infers next year and recognises school start", async () => {
  assert.match(JSON.stringify(await say("12/25放假嗎？")), /行憲/);
  assert.match(JSON.stringify(await say("2月5日有放假嗎")), /除夕/);
  assert.match(JSON.stringify(await say("什麼時候開學")), /2027\/02\/22/);
});

test("a provider error before delivery does not swallow an actual redelivery", async () => {
  const db = database();
  let attempts = 0;
  const send = () =>
    handle(
      event("白球"),
      env,
      db,
      async (url) => {
        assert.match(url, /message\/reply$/);
        return ++attempts === 1 ? new Response("", { status: 503 }) : Response.json({});
      },
      instant,
    );
  await assert.rejects(send);
  assert.equal(await send(), "replied");
  assert.equal(await send(), "duplicate");
  assert.equal(attempts, 2);
});
test("coat identity is consistent even without any model or photo", async () => {
  for (const phrase of [
    "你是什麼顏色的貓？",
    "你是白貓嗎？",
    "小雲的毛色是什麼",
    "你長什麼樣子？",
    "你是賓士貓嗎？",
  ]) {
    const [m] = await say(phrase);
    assert.equal(m.type, "text");
    assert.match(m.text, /黑白賓士貓/);
  }
  assert.doesNotMatch((await say("外面有隻白貓從窗邊走過去"))[0].text, /黑白賓士貓/);
});
