import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handle, tables } from "../src/line.mjs";
import { scheduleTable, register } from "../src/schedule.mjs";
import { cityKey } from "../src/preferences.mjs";

const start = Date.parse("2027-03-01T00:02:00+08:00");
const cutoff = "2027-03-22T00:00:00+08:00";
async function setup() {
  const conn = new DatabaseSync(":memory:");
  const db = (q, ...args) => conn.prepare(q).all(...args);
  tables(db);
  scheduleTable(db);
  const env = {
    CHAT_ROSTER: "on",
    MORNING_KEY: "demo",
    DELIVERY_SEAL: btoa("d".repeat(32)),
    LINE_CHANNEL_ACCESS_TOKEN: "mock",
    LINE_CHANNEL_SECRET: "mock",
    OPENAI_MODE: "text-backup",
    OPENAI_GRANT_UNTIL: cutoff,
    OPENAI_API_KEY: "mock",
    FREE_AI: "on",
    AI: { run: async () => null },
  };
  register(db, {
    owner: await cityKey("demo", "owner"),
    guest: await cityKey("demo", "guest"),
    mode: "daily",
    sealed: { owner: "demo", guest: "demo" },
    time: start,
  });
  const requests = [];
  let seq = 0,
    result,
    answer;
  const fetcher = async (url, req) => {
    if (url === "https://api.line.me/v2/bot/message/reply") {
      result = JSON.parse(req.body).messages[0];
      return new Response("{}");
    }
    if (url.startsWith("https://api-data.line.me/"))
      return new Response("fixture", {
        headers: { "Content-Type": url.includes("/111/") ? "image/jpeg" : "audio/m4a" },
      });
    if (url.startsWith("https://news.google.com/")) return new Response("");
    requests.push({ url, req, body: JSON.parse(req.body) });
    if (answer === "timeout") throw Error("timeout");
    return Response.json({
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: answer ?? "有一隻鳥。" + seq }] }],
    });
  };
  const send = async (t, who = "owner", time = start) => {
    result = null;
    await handle(
      {
        type: "message",
        webhookEventId: String(++seq),
        source: { type: "user", userId: who },
        replyToken: "mock",
        message: typeof t === "string" ? { type: "text", text: t } : t,
      },
      env,
      db,
      fetcher,
      new Date(time),
    );
    return result?.text;
  };
  return { env, db, requests, send, setReply: (t) => (answer = t) };
}

test("free first, fallback for owner text only, no unrelated media, history, IDs or tools", async () => {
  const { env, send, requests } = await setup();
  env.AI.run = async () => ({ response: "躲在外面的樹上。" });
  assert.equal(await send("麻雀呢"), "躲在外面的樹上。");
  env.AI.run = async (_, data) => (data.audio ? { text: "錄音秘密" } : { response: "私下的聲音" });
  await send({ type: "audio", id: "222" });
  env.AI.run = async () => ({ response: "圖裡的外套" });
  await send({ type: "image", id: "111" });
  env.AI.run = async () => null;
  await send("還有什麼動物", "guest");
  await send("另一個問題", "unknown");
  await send("查一下最新新聞");
  await send("照片上面有什麼");
  await send({ type: "image", id: "111" });
  await send({ type: "audio", id: "222" });
  assert.equal(requests.length, 0);
  assert.match(await send("樹上好吵"), /^有一隻鳥/);
  assert.equal(requests.length, 1);
  const [{ url, req, body }] = requests;
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(req.redirect, "manual");
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.reasoning.effort, "low");
  assert.equal(body.store, false);
  assert.equal(body.tools, undefined);
  assert.equal(body.max_output_tokens, 384);
  assert.equal(body.service_tier, "default");
  assert.deepEqual(
    body.input.map((m) => m.content),
    ["麻雀呢", "躲在外面的樹上。", "樹上好吵"],
  );
  assert.doesNotMatch(req.body, /錄音秘密|圖裡的外套|私下的聲音|mock|owner|guest|data:image/);
});

test("repeated output is rejected on both routes, even if punctuation changes", async () => {
  const { env, requests, send, setReply } = await setup();
  env.AI.run = async () => ({ response: "下巴這裡。" });
  await send("摸哪裡");
  setReply("下巴這裡！");
  assert.match(await send("可以抱你嗎"), /抱/);
  assert.equal(requests.length, 1);
  env.AI.run = async () => ({ response: "我在聽，你繼續說。" });
  setReply("我去窗邊了。");
  assert.equal(await send("你去哪了"), "我去窗邊了。");
  assert.equal(requests.length, 2);
});

test("attempts capped across clears, timeouts, Taipei midnights and grant expiry", async () => {
  const { env, db, send, requests, setReply } = await setup();
  setReply("timeout");
  for (let i = 0; i < 25; i++) await send("短訊息" + i);
  await send("忘掉剛才");
  await send("再問一次");
  assert.equal(requests.length, 24);
  await send("隔天", "owner", start + 86400000);
  assert.equal(requests.length, 25);
  db("UPDATE meter SET amount=479 WHERE id LIKE 'grant:%'");
  await send("最後一則", "owner", start + 86400000);
  await send("還有嗎", "owner", start + 2 * 86400000);
  assert.equal(requests.length, 26);
  assert.equal(db("SELECT amount FROM meter WHERE id LIKE 'grant:%'")[0].amount, 480);
  await send("到期", "owner", Date.parse(cutoff));
  assert.equal(requests.length, 26);
  assert.equal(db("SELECT * FROM meter WHERE id LIKE 'grant:%'").length, 0);
  env.OPENAI_MODE = "grants";
  await send("舊設定不可啟用");
  assert.equal(requests.length, 26);
});

test("long UTF-8 conversations trim pairs within the precharged byte limit", async () => {
  const { send, requests } = await setup();
  for (let i = 0; i < 8; i++) await send("很長的話".repeat(240) + i);
  assert.equal(requests.length, 8);
  for (const { body, req } of requests) {
    assert.ok(Buffer.byteLength(req.body) <= 7000);
    assert.ok(body.input.length <= 7);
    assert.equal(body.input.length % 2, 1);
    assert.equal(body.input.at(-1).role, "user");
  }
});

test("an exhausted free pool skips further attempts, returns to free at 08:00, and keeps the guest separate", async () => {
  const { env, requests, send, db } = await setup();
  let count = 0;
  env.AI.run = async () => {
    if (!count++) throw Error("AiError: 4006: daily free allocation exhausted");
    return { response: "樹枝在晃。" };
  };
  assert.match(await send("外面有誰"), /一隻鳥/);
  assert.match(await send("那是誰", "guest"), /額度/);
  assert.equal(await send("遠處有什麼", "guest"), undefined);
  assert.match(await send("想摸摸你", "guest"), /下巴/);
  assert.match(await send("在哪邊"), /一隻鳥/);
  assert.equal(count, 1);
  assert.equal(await send("窗外呢", "owner", Date.parse("2027-03-01T08:00:00+08:00")), "樹枝在晃。");
  assert.equal(count, 2);
  assert.equal(requests.length, 2);
  assert.equal(db("SELECT * FROM meter WHERE id='free-limit'").length, 0);
});
