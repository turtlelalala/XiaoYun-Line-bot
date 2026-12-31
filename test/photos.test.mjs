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
  assert.equal(calls.length, 3);
  for (const call of calls.slice(1)) {
    assert.match(call.name, /qwen/);
    assert.equal(call.reasoning_effort, "low");
    assert.equal(call.messages.length, 2);
    const [prompt, image] = call.messages.at(-1).content;
    assert.equal(image.image_url.url, "data:image/png;base64," + btoa("test image"));
    if (call === calls.at(-1)) assert.ok(prompt.text.includes(question));
  }
  assert.deepEqual(
    downloads,
    Array(2).fill("https://api-data.line.me/v2/bot/message/" + photo.id + "/content"),
  );
  assert.doesNotMatch(sessions(), /182736455463|data:image|dGVzdCBpbWFnZQ/);
});

test("a new, unreadable photo invalidates the old one and never gets a text-only guess", async () => {
  const { send, downloads, calls } = chat((url) =>
    url.includes(photo.id) ? png() : new Response(null, { status: 403 }),
  );
  await send(photo);
  assert.match(await send({ ...photo, id: "98" }), /再傳/);
  assert.match(await send("你覺得他帥不帥"), /再傳/);
  assert.equal(calls.length, 1);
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
    assert.match(await send(question), /再傳/);
    assert.match(await send(photo), /再傳/);
    assert.match(await send("這張好看嗎"), /再傳/);
  }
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
    assert.equal(calls.length, 1);
  }
});
