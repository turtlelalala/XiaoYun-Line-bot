import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handle, tables } from "../src/line.mjs";

const photo = { type: "image", id: "182736455463" };
const question = "這件外套好不好看？";
const png = () => new Response("test image", { headers: { "content-type": "image/png" } });

function chat(download = png, replyStatus = () => 200) {
  const conn = new DatabaseSync(":memory:");
  const db = (sql, ...params) => conn.prepare(sql).all(...params);
  tables(db);
  const calls = [],
    downloads = [],
    replies = [];
  const env = {
    LINE_CHANNEL_SECRET: "test",
    LINE_CHANNEL_ACCESS_TOKEN: "test",
    DELIVERY_SEAL: btoa("s".repeat(32)),
    FREE_AI: "on",
    AI: {
      async run(name, data) {
        calls.push({ name, ...data });
        return { choices: [{ message: { content: "<think>hidden</think>紅色外套。" } }] };
      },
    },
  };
  const fetcher = async (url, req) => {
    if (url === "https://api.line.me/v2/bot/message/reply") {
      replies.push(JSON.parse(req.body).messages[0].text);
      return new Response("{}", { status: replyStatus(replies.length) });
    }
    downloads.push(url);
    return download(url);
  };
  let seq = 0;
  async function send(input, userId = "one", seconds = 0) {
    const message = typeof input === "string" ? { type: "text", text: input } : input;
    const event = {
      type: "message",
      webhookEventId: String(++seq),
      replyToken: "mock",
      source: { type: "user", userId },
      message,
    };
    await handle(event, env, db, fetcher, new Date(1_800_000_000_000 + seconds * 1000));
    return replies.at(-1);
  }
  return { send, calls, downloads, env, sessions: () => JSON.stringify(db("SELECT data FROM sessions")) };
}

test("photo and its follow-up both use pixels, without unrelated chat or a stored image", async () => {
  const { send, calls, downloads, sessions } = chat();
  await send("前面的私事");
  assert.equal(await send(photo), "紅色外套。");
  assert.equal(await send(question, "one", 12), "紅色外套。");
  const reads = calls.filter((call) => Array.isArray(call.messages.at(-1).content));
  assert.equal(reads.length, 2);
  for (const call of reads) {
    assert.match(call.name, /qwen/);
    assert.equal(call.reasoning_effort, "low");
    assert.equal(call.messages.length, 2);
    const [prompt, image] = call.messages.at(-1).content;
    assert.equal(image.image_url.url, "data:image/png;base64," + btoa("test image"));
    if (call === reads.at(-1)) assert.ok(prompt.text.includes(question));
  }
  assert.deepEqual(
    downloads,
    Array(2).fill("https://api-data.line.me/v2/bot/message/" + photo.id + "/content"),
  );
  assert.doesNotMatch(sessions(), /182736455463|data:image|dGVzdCBpbWFnZQ/);
});

test("a photo continues the exchange, a choice sees the same image, the next chat recalls the choice", async () => {
  const { send, env, calls, downloads, sessions } = chat();
  const replies = ["我想吃罐頭。", "先開前面那罐。", "後面那罐留明天。", "嗯，我等你。"];
  env.AI.run = async (_, { messages }) => {
    calls.push(messages);
    const pixels = Array.isArray(messages.at(-1).content);
    return { response: pixels ? "兩個罐頭，前藍後紫。" : replies.shift() };
  };
  await send("餓了嗎？");
  assert.equal(await send(photo), "先開前面那罐。");
  assert.equal(await send("那另外一罐呢？"), "後面那罐留明天。");
  await send("好，等等喔");
  assert.equal(downloads.length, 2);
  for (const i of [1, 3]) {
    assert.equal(calls[i].length, 2);
    assert.doesNotMatch(JSON.stringify(calls[i]), /餓了嗎|我想吃|開前面|你第一眼/);
    assert.match(JSON.stringify(calls[i + 1]), /前藍後紫/);
    assert.doesNotMatch(JSON.stringify(calls[i + 1]), /data:image/);
  }
  assert.match(JSON.stringify(calls[2]), /我想吃罐頭/);
  assert.match(JSON.stringify(calls[4]), /先開前面/);
  assert.match(JSON.stringify(calls[5]), /留明天/);
  assert.doesNotMatch(sessions(), /前藍後紫/);
  await send("換個話題吧", "one", 301);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /留明天|先開前面/);
});

test("a new, unreadable photo invalidates the old one and never gets a text-only guess", async () => {
  const { send, downloads, calls } = chat((url) =>
    url.includes(photo.id) ? png() : new Response(null, { status: 403 }),
  );
  await send(photo);
  assert.match(await send({ ...photo, id: "98" }), /再傳/);
  assert.match(await send("你覺得他帥不帥"), /再傳/);
  assert.equal(calls.length, 2);
  assert.equal(downloads.length, 2);
  await send("今天有點累");
  assert.equal(typeof calls.at(-1).messages.at(-1).content, "string");
});

test("timeout, empty vision output and failed follow-up do not invent a description", async () => {
  for (const fail of [
    () => {
      throw Error("timeout");
    },
    () => ({ choices: [{ message: { content: "<think>only" } }] }),
    () => ({ choices: [{ finish_reason: "length", message: { content: "half a sentence" } }] }),
  ]) {
    const { send, env } = chat();
    await send(photo);
    env.AI.run = fail;
    assert.match(await send(question), /再問/);
    assert.match(await send(photo), /再問/);
    assert.match(await send("這張好看嗎"), /再問/);
  }
});

test("a temporary model outage permits a fresh read on request without uploading again", async () => {
  const { send, env, downloads, sessions } = chat();
  const original = env.AI.run;
  env.AI.run = async () => null;
  assert.match(await send(photo), /再問/);
  env.AI.run = original;
  assert.equal(await send("你想要哪個？"), "紅色外套。");
  assert.equal(downloads.length, 2);
  assert.doesNotMatch(sessions(), /再問|182736455463/);
});

test("a request to read lettering gets the reading verbatim without a second model rewriting it", async () => {
  const { send, env, calls } = chat();
  await send(photo);
  calls.length = 0;
  env.AI.run = async (_, { messages }) => {
    calls.push(messages);
    return { response: Array.isArray(messages.at(-1).content) ? "上面寫「橘子」。" : "看不清楚。" };
  };
  assert.equal(await send("最上面的大字寫什麼？"), "上面寫「橘子」。");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 2);
});

test("chatting with the cat does not reopen the image, and a new one discards the previous choice", async () => {
  const { send, downloads, calls } = chat();
  await send(photo);
  await send("小雲你好可愛");
  await send("我寫了兩篇作文");
  assert.equal(downloads.length, 1);
  assert.match(JSON.stringify(calls.at(-1).messages), /傳了一張照片/);
  await send({ ...photo, id: "123" });
  const last = calls.at(-1).messages;
  assert.doesNotMatch(JSON.stringify(last.slice(1, -1)), /傳了一張照片/);
  assert.match(JSON.stringify(last), /小雲你好可愛/);
});

test("when the image is unclear the speaker cannot invent a subject from the previous exchange", async () => {
  const { send, env } = chat();
  await send("想吃什麼？");
  env.AI.run = async (_, { messages }) => ({
    response: Array.isArray(messages.at(-1).content) ? "看不清楚。" : "兔子。",
  });
  assert.match(await send(photo), /看不清楚/);
});

test("a rejected LINE reply cannot restore the preceding photo", async () => {
  const { send, downloads } = chat(png, (n) => (n === 2 ? 400 : 200));
  await send(photo);
  await assert.rejects(send({ ...photo, id: "97" }), /LINE request failed/);
  assert.match(await send("這個人帥嗎？"), /傳給我/);
  assert.equal(downloads.length, 2);
});

test("photo access stays in the same chat and expires or clears on request", async () => {
  const { send, downloads, sessions } = chat();
  await send(photo);
  await send(question, "two");
  await send("今晚想早點睡");
  assert.match(await send("照片裡是什麼顏色", "one", 301), /傳給我/);
  assert.equal(downloads.length, 1);
  assert.doesNotMatch(sessions(), /photo/);
  await send(photo);
  await send("忘掉剛才");
  await send(question);
  assert.equal(downloads.length, 2);
});

test("a LINE quote must match the current photo and cannot select a different message", async () => {
  const { send, downloads } = chat();
  await send(photo);
  const quote = { type: "text", text: "怎麼樣？", quotedMessageId: "123" };
  assert.match(await send(quote), /再傳/);
  assert.equal(downloads.length, 1);
  assert.equal(await send({ ...quote, quotedMessageId: photo.id }), "紅色外套。");
  assert.equal(downloads.length, 2);
});

test("bounded downloads reject oversized previews and never follow a user-supplied URL", async () => {
  const { send, downloads, calls } = chat(
    () => new Response(new Uint8Array(2400001), { headers: { "content-type": "image/png" } }),
  );
  assert.match(await send(photo), /再傳/);
  assert.match(await send({ ...photo, id: "https://example.org" }), /再傳/);
  assert.equal(downloads.length, 2);
  assert.equal(calls.length, 0);
});

test("large or unsupported originals can use a bounded LINE preview", async () => {
  for (const headers of [
    { "content-type": "image/heic" },
    { "content-type": "image/jpeg", "content-length": "2500000" },
  ]) {
    const { send, downloads, calls } = chat((url) =>
      url.endsWith("/preview") ? png() : new Response("raw", { headers }),
    );
    assert.equal(await send(photo), "紅色外套。");
    assert.equal(downloads.length, 2);
    assert.equal(downloads[1], downloads[0] + "/preview");
    assert.equal(calls.length, 2);
  }
});
