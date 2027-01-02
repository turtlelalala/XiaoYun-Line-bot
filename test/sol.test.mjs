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
    OPENAI_MODE: "sol-low",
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
    last,
    result,
    answer;
  const fetcher = async (url, req) => {
    if (url === "https://api.line.me/v2/bot/message/reply") {
      last = JSON.parse(req.body).messages;
      result = last[0];
      return new Response("{}");
    }
    if (url.startsWith("https://api-data.line.me/"))
      return new Response("fixture", {
        headers: { "Content-Type": url.includes("/111/") ? "image/jpeg" : "audio/m4a" },
      });
    if (url.startsWith("https://news.google.com/")) return new Response("");
    requests.push({ url, req, body: JSON.parse(req.body) });
    if (answer === "timeout") throw Error("timeout");
    const content =
      typeof answer === "object" ? answer : { lines: [answer ?? "有一隻鳥。" + seq], sticker: "none" };
    return Response.json({
      model: "gpt-6.2-sol",
      usage: { input_tokens: 600, output_tokens: 45 },
      status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(content) }] }],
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
  return { env, db, requests, send, last: () => last, setReply: (t) => (answer = t) };
}

test("midnight keeps a conversation together, a long break closes it, and recall is dated", async () => {
  const { send, requests, setReply, env } = await setup();
  env.OPENAI_GRANT_USD = "2";
  const ask = (time, q) => send(q, "owner", Date.parse("2027-03-" + time + ":00+08:00"));
  setReply("我在紙箱裡等你。");
  await ask("01T23:59", "我先吃宵夜喔");
  setReply("有個洞可以偷看。");
  await ask("02T00:01", "那裡好玩嗎");
  assert.equal(requests.at(-1).body.input.at(-2).content, "我在紙箱裡等你。");

  setReply("幹嘛？");
  await ask("02T12:29", "小雲啊");
  const noon = requests.at(-1).body;
  assert.deepEqual(noon.input, [{ role: "user", content: "小雲啊" }]);
  assert.match(noon.instructions, /2027-03-02.*中午.*12:29/);
  setReply("你吃宵夜的時候我在紙箱裡。");
  await ask("02T12:30", "昨晚你躲在哪？");
  const recall = requests.at(-1).body;
  assert.match(recall.input[0].content, /舊對話.*2027-03-01 23:59.*宵夜/s);
  assert.equal(recall.input[1].content, "我在紙箱裡等你。");
  assert.doesNotMatch(recall.instructions, /宵夜|我在紙箱/);
  setReply("有啊。");
  await ask("02T12:31", "你很得意喔");
  assert.doesNotMatch(JSON.stringify(requests.at(-1).body.input), /等你|偷看/);
  await ask("02T23:59", "還記得昨天我們說什麼嗎");
  assert.doesNotMatch(JSON.stringify(requests.at(-1).body.input), /我先吃宵夜|我在紙箱裡等你/);
  assert.equal(requests.length, 6);
});

test("a session upgrade cannot promote an undated scene or extend its expiry", async () => {
  const { db, send, requests } = await setup();
  await send("來一下");
  const legacy = { turns: [["飛走了嗎", "還在窗戶旁邊。", null, "text"]] };
  db("UPDATE sessions SET data=?,until_ms=?", JSON.stringify(legacy), start + 120000);
  await send("早啊", "owner", start + 1000);
  assert.equal(requests.at(-1).body.input.length, 1);
  await send("還記得之前說什麼嗎", "owner", start + 60000);
  assert.match(requests.at(-1).body.input[0].content, /時間不詳.*飛走/);
  await send("上次呢", "owner", start + 120000);
  assert.doesNotMatch(JSON.stringify(requests.at(-1).body.input), /飛走|窗戶/);
  assert.doesNotMatch(db("SELECT data FROM sessions")[0].data, /飛走|窗戶/);
});

test("only the owner gets the house joke and the name is scoped to relevant turns", async () => {
  const { env, send, requests } = await setup();
  env.OWNER_PERSON = "小海";
  const free = [];
  env.AI.run = async (_, data) => {
    free.push(data.messages);
    return { response: "嗯？" };
  };
  await send("誰的人？", "guest");
  await send("剛才在忙喔？");
  await send("那小海是誰的人？");
  assert.doesNotMatch(JSON.stringify(free), /小海|你的人/);
  assert.doesNotMatch(requests[0].body.instructions, /小海/);
  assert.match(requests[1].body.instructions, /小海.*你的人/);
  assert.match(requests[1].body.instructions, /我的人/);
});

test("distinguish both people on a direct question without scripting ordinary banter", async () => {
  const { env, send, setReply } = await setup();
  env.OWNER_PERSON = "小海";
  setReply("小海是我的人。你也是。");
  const answer = await send("小海是誰的人？我呢？");
  assert.match(answer, /小海.*你.*你.*我/);
  setReply("他跑很快。那我就先在終點等。");
  assert.equal(await send("小海跑得好快！"), "他跑很快。那我就先在終點等。");
  setReply("你歸我管。小海歸你管。");
  assert.equal(await send("我是誰的人？那小海呢？"), "你歸我管。小海歸你管。");
});

test("Sol low sees the owner's other turns and photo together, with no guest or recording data", async () => {
  const { send, env, requests, db, setReply } = await setup();
  let free = 0;
  env.AI.run = async (_, d) => {
    free++;
    return d.audio ? { text: "錄音秘密" } : { response: "免費回答" + free };
  };
  setReply("我想吃罐頭。");
  assert.equal(await send("想吃什麼？"), "我想吃罐頭。");
  assert.equal(free, 0);
  const photo = { type: "image", id: "111" };
  await send("小貓呢？", "guest");
  await send(photo, "guest");
  await send("另一個問題", "unknown");
  await send("查一下最新新聞");
  await send({ type: "audio", id: "222" });
  assert.equal(requests.length, 1);
  setReply("前面那罐。");
  assert.equal(await send(photo), "前面那罐。");
  setReply("後面那罐留明天。");
  assert.equal(await send("另一罐呢？"), "後面那罐留明天。");
  await send("好，那你等我");
  assert.equal(requests.length, 4);
  for (const { url, req, body } of requests) {
    assert.equal(url, "https://api.openai.com/v1/responses");
    assert.equal(req.redirect, "manual");
    assert.equal(body.model, "gpt-6.2-sol");
    assert.equal(body.reasoning.effort, "low");
    assert.equal(body.store, false);
    assert.equal(body.service_tier, "default");
    assert.equal(body.tools, undefined);
    assert.ok(body.max_output_tokens <= 384);
    assert.equal(body.text.format.strict, true);
    assert.doesNotMatch(req.body, /錄音秘密|免費回答|mock|owner|guest/);
  }
  for (const { body } of requests.slice(1, 3)) {
    assert.match(JSON.stringify(body.input), /我想吃罐頭/);
    const [, image] = body.input.at(-1).content;
    assert.equal(image.type, "input_image");
    assert.equal(image.image_url, "data:image/jpeg;base64," + btoa("fixture"));
    assert.equal(image.detail, "high");
  }
  assert.match(requests[2].req.body, /前面那罐/);
  assert.match(requests[3].req.body, /留明天/);
  assert.doesNotMatch(requests[3].req.body, /data:image/);
  assert.doesNotMatch(JSON.stringify(db("SELECT data FROM sessions")), /data:image|Zml4dHVyZQ/);
});
test("a direct reading of the next photo keeps the pending question and strips unrelated history", async () => {
  const { send, requests, setReply } = await setup();
  await send("這是私人話題");
  await send("這張照片最上面寫什麼字？");
  setReply("春天");
  assert.equal(await send({ type: "image", id: "111" }), "春天");
  const input = requests.at(-1).body.input;
  assert.equal(input.length, 1);
  assert.match(input[0].content[0].text, /最上面/);
  assert.doesNotMatch(JSON.stringify(input), /私人話題/);
});
test("multiple bubbles and a fitting sticker form one reply, with cooldown and no incongruous reactions", async () => {
  const { send, setReply, last, requests } = await setup();
  setReply({ lines: ["要。", "你手先不要收回去。"], sticker: "hug" });
  await send("要抱抱嗎");
  assert.deepEqual(
    last().map((x) => x.type),
    ["text", "text", "sticker"],
  );
  assert.equal(last()[2].stickerId, "52002737");
  setReply({ lines: ["你抱久一點。"], sticker: "hug" });
  await send("好啊，抱你。");
  assert.equal(last().length, 1);
  assert.equal(requests.at(-1).body.input.length, 3);
  assert.match(requests.at(-1).body.input[1].content, /不要收回去/);
  await send("忘掉剛才");
  setReply({ lines: ["過來，靠著我。"], sticker: "cheer" });
  await send("今天很難過");
  assert.deepEqual(
    last().map((x) => x.type),
    ["text"],
  );
});
test("free fallback covers malformed, empty and repeated responses without exposing the format", async () => {
  const { send, requests, env, setReply } = await setup();
  env.AI.run = async () => ({ response: "我躲在紙箱裡。" });
  setReply("我躲在門後。");
  await send("哪裡");
  setReply("我躲在門後！");
  assert.equal(await send("還有哪裡？"), "我躲在紙箱裡。");
  env.AI.run = async () => ({ response: "我在聽，你繼續說。" });
  setReply({ lines: [], sticker: "invalid" });
  assert.match(await send("可以抱你嗎"), /抱/);
  assert.equal(requests.length, 3);
});
test("a short turn uses the remaining budget by dropping the oldest pairs before reserving", async () => {
  const { db, env, send, requests, setReply } = await setup();
  env.OWNER_PERSON = "小海";
  env.AI.run = async () => {
    throw Error("unexpected fallback");
  };
  for (let i = 0; i < 8; i++) {
    setReply("坐在同一個地方看窗戶。" + i);
    await send("這邊有幾隻鳥啊" + i);
  }
  for (const key of ["backup:2027-03-01", "grant:" + cutoff]) {
    db("UPDATE meter SET amount=16 WHERE id=?", key);
    db("UPDATE meter SET amount=35500 WHERE id=?", "usd:" + key);
  }
  db("INSERT INTO meter VALUES('free-retry',1,?)", start + 300000);
  setReply("窗邊啊。");
  assert.equal(await send("小貓咪呢"), "窗邊啊。");
  assert.equal(requests.length, 9);
  const { body, req } = requests.at(-1);
  assert.equal(body.reasoning.effort, "low");
  assert.equal(body.model, "gpt-6.2-sol");
  assert.ok((Buffer.byteLength(req.body) + 512) * 2.5 + body.max_output_tokens * 10 <= 12500);
  assert.ok(body.input.length >= 3 && body.input.length < 17);
  assert.match(body.input.at(-2).content, /7$/);
  assert.equal(db("SELECT amount FROM meter WHERE id='backup:2027-03-01'")[0].amount, 17);
  assert.equal(db("SELECT amount FROM meter WHERE id='usd:backup:2027-03-01'")[0].amount, 37450);
});

test("a reduced output allowance never drops thinking, accepts an unaffordable photo or frees a failed hold", async () => {
  const { db, send, env, requests, setReply } = await setup();
  env.OWNER_PERSON = "小海";
  db("INSERT INTO meter VALUES('free-retry',1,?)", start + 60000);
  db("INSERT INTO meter VALUES('usd:backup:2027-03-01',37200,?)", start + 2 * 86400000);
  await send({ type: "image", id: "111" });
  assert.equal(requests.length, 0);
  assert.equal(db("SELECT amount FROM meter WHERE id='usd:backup:2027-03-01'")[0].amount, 37200);
  setReply("timeout");
  await send("貓貓寶貝");
  assert.equal(requests.length, 1);
  const { body, req } = requests[0];
  assert.equal(body.reasoning.effort, "low");
  assert.equal(body.max_output_tokens, 256);
  const hold = Math.ceil((Buffer.byteLength(req.body) + 512) * 2.5 + body.max_output_tokens * 10);
  assert.ok(hold <= 10800);
  assert.equal(db("SELECT amount FROM meter WHERE id='usd:backup:2027-03-01'")[0].amount, 37200 + hold);
  assert.match(await send("窗外有什麼？"), /免費備援/);
  assert.equal(requests.length, 1);
});

test("daily and period caps include previous usage, survive forget and count failed attempts", async () => {
  const { send, requests, db, setReply } = await setup();
  db("INSERT INTO meter VALUES(?,?,?)", "grant:" + cutoff, 477, Date.parse(cutoff));
  db("INSERT INTO meter VALUES(?,?,?)", "backup:2027-03-01", 23, start + 2 * 86400000);
  await send("第一次");
  await send("忘掉剛才");
  await send("第二次");
  assert.equal(requests.length, 0, "conservative reservation won't fit remaining old allowance");
  db("UPDATE meter SET amount=0 WHERE id LIKE 'grant:%' OR id LIKE 'backup:%'");
  await send("可以回來嗎");
  assert.equal(requests.length, 1);
  assert.equal(db("SELECT amount FROM meter WHERE id LIKE 'grant:%'")[0].amount, 1);
  setReply("timeout");
  for (let n = 0; n < 25; n++) await send("重新試試" + n);
  assert.ok(requests.length < 10 && requests.length > 1);
  const n = requests.length;
  await send("忘掉剛才");
  await send("再問");
  assert.equal(requests.length, n);
  await send("新的一天", "owner", start + 86400000);
  assert.equal(requests.length, n + 1);
  await send("到期", "owner", Date.parse(cutoff));
  assert.equal(requests.length, n + 1);
  assert.equal(db("SELECT * FROM meter WHERE id LIKE 'grant:%'").length, 0);
});
test("a private period budget replaces both count caps and carries forward the existing spend", async () => {
  const { db, env, requests, send } = await setup();
  env.OPENAI_GRANT_USD = "3.50";
  const grant = "grant:" + cutoff;
  for (const [key, count, spent] of [
    ["backup:2027-03-01", 24, 48000],
    [grant, 480, 960000],
  ]) {
    db("INSERT INTO meter VALUES(?,?,?)", key, count, Date.parse(cutoff));
    db("INSERT INTO meter VALUES(?,?,?)", "usd:" + key, spent, Date.parse(cutoff));
  }
  await send("你在看什麼？", "guest");
  assert.equal(requests.length, 0);
  await send("你在看什麼？");
  await send({ type: "image", id: "111" });
  assert.equal(requests.length, 2);
  assert.equal(db("SELECT amount FROM meter WHERE id=?", grant)[0].amount, 482);
  assert.equal(db("SELECT amount FROM meter WHERE id=?", "usd:" + grant)[0].amount, 963900);
  db("UPDATE meter SET amount=3499999 WHERE id=?", "usd:" + grant);
  await send("忘掉剛才");
  await send("再問一次", "owner", start + 86400000);
  assert.equal(requests.length, 2);
  assert.equal(db("SELECT amount FROM meter WHERE id=?", "usd:" + grant)[0].amount, 3499999);
  await send("再問一次", "owner", Date.parse(cutoff));
  assert.equal(requests.length, 2);
});

test("a period ceiling includes outstanding reservations and cannot be reset by changing the amount", async () => {
  const { prepareAI } = await import("../src/limits.mjs");
  const { db, env } = await setup();
  const configure = (budget) => {
    const io = { now: new Date(start) };
    prepareAI({ ...env, OPENAI_GRANT_USD: budget }, io, db, "fake", true);
    return io;
  };
  const io = configure("2");
  const settle = io.reserve(1999999);
  assert.equal(typeof settle, "function");
  assert.equal(io.reserve(2), undefined);
  assert.equal(configure("1").reserve(1), undefined);
  settle(1990000);
  assert.equal(typeof configure("2.00").reserve(10000), "function");
  assert.equal(io.reserve(1), undefined);
});

test("invalid private amounts fail closed instead of enabling legacy spending", async () => {
  const { env, requests, send } = await setup();
  for (const value of ["", "0", "0.00", "-1", "1e2", "1.001", "Infinity", "3 USD", " 3"]) {
    env.OPENAI_GRANT_USD = value;
    await send("你躲去哪了？");
  }
  assert.equal(requests.length, 0);
});

test("the previous case of exhausted Workers AI still allows Sol owner photos and excludes guests", async () => {
  const { send, requests, env } = await setup();
  env.AI.run = async () => {
    throw Error("AiError: 4006: daily free allocation exhausted");
  };
  assert.match(await send("再聊一下", "guest"), /額度/);
  assert.match(await send({ type: "image", id: "111" }), /鳥/);
  assert.match(await send("你選哪個？"), /鳥/);
  assert.equal(requests.length, 2);
});
test("successful uses stay inside the count and price caps and trim long text by complete turns", async () => {
  const { send, requests } = await setup();
  for (let i = 0; i < 26; i++) await send("很長的話".repeat(240) + i);
  assert.ok(requests.length > 8 && requests.length <= 24);
  for (const { body, req } of requests) {
    assert.ok(Buffer.byteLength(req.body) <= 7000);
    assert.ok(body.input.length <= 7);
    assert.equal(body.input.length % 2, 1);
    assert.equal(body.input.at(-1).role, "user");
  }
});

test("incoming sticker meaning, current topic and opt-out matter more than the turn number", async () => {
  for (const [keywords, hint, mood, reply, picture] of [
    [["Hug"], "抱抱", "hug", "好，抱一下。", "52002737"],
    [["Good night"], "晚安", "night", "那我也睡了。", "52002761"],
    [["sad", "cry"], "哭哭", "cheer", "先靠著我。", undefined],
    [[], "沒有表情資訊", "heart", "想你。", undefined],
  ]) {
    const { send, last, requests, setReply } = await setup();
    setReply("窗邊有個位置。");
    await send("我想坐沙發");
    setReply({ lines: [reply], sticker: mood });
    await send({
      type: "sticker",
      packageId: "777",
      stickerId: "333",
      keywords: [...keywords, "untrusted-payload"],
    });
    assert.match(requests.at(-1).req.body, /窗邊有個位置/);
    assert.ok(requests.at(-1).req.body.includes(hint));
    assert.doesNotMatch(requests.at(-1).req.body, /untrusted-payload|stickerId/);
    assert.equal(last()[1]?.stickerId, picture);
  }
});

test("price holds settle once and missing usage, attempted resets and concurrent calls cannot free earlier holds", async () => {
  const { prepareAI } = await import("../src/limits.mjs");
  const { db, env } = await setup();
  const io = { now: new Date(start) };
  prepareAI(env, io, db, "fake", true);
  const hold = io.reserve(30000);
  assert.equal(typeof hold, "function");
  assert.equal(io.reserve(19000), undefined);
  hold(0);
  assert.equal(io.reserve(19000), undefined);
  hold(2500);
  hold(5);
  assert.equal(db("SELECT amount FROM meter WHERE id LIKE 'usd:grant:%'")[0].amount, 2500);
  assert.equal(typeof io.reserve(30000), "function");
  assert.equal(io.reserve(16000), undefined);
  db("UPDATE meter SET amount=480 WHERE id LIKE 'grant:%'");
  assert.equal(io.reserve(2000), undefined);
  db("UPDATE meter SET amount=40 WHERE id LIKE 'grant:%'");
  db("UPDATE meter SET amount=959000 WHERE id LIKE 'usd:grant:%'");
  assert.equal(io.reserve(2000), undefined);
  const disabled = { now: new Date(start) };
  prepareAI({ ...env, OPENAI_GRANT_UNTIL: "2099-01-01T12:00:00" }, disabled, db, "fake", true);
  assert.equal(disabled.reserve, undefined);
});

test("Sol keeps a cat's decision across turns without learning a nickname for its paws", async () => {
  const { send, requests, setReply } = await setup();
  setReply("不給。（用白手套擋住肚皮）");
  await send("給我揉揉肚子？");
  setReply("我想躺著而已。");
  assert.equal(await send("就一下呢？"), "我想躺著而已。");
  const { input, instructions } = requests.at(-1).body;
  assert.doesNotMatch(instructions, /白手套/);
  assert.match(instructions, /肚/);
  assert.match(input.at(-2).content, /不給/);
  assert.doesNotMatch(input.at(-2).content, /白手套/);
  assert.equal(requests.length, 2);
});

test("short exchanges keep a cat's unfinished business through praise without adding an API call", async () => {
  const { send, requests, setReply } = await setup();
  const lines = [
    ["有一條緞帶。", "等它動。"],
    ["它怎麼會動", "風吹的。"],
    ["看多久了", "剛剛開始。"],
    ["你很專心欸", "嗯。"],
    ["走吧", "等一下。"],
    ["還在等喔", "有一點點了。"],
  ];
  for (const [q, a] of lines) {
    setReply(a);
    await send(q);
  }
  setReply("噓。它動了。");
  assert.equal(await send("好可愛喔"), "噓。它動了。");
  assert.equal(requests.length, lines.length + 1);
  const { input, instructions } = requests.at(-1).body;
  assert.deepEqual(
    input.map((m) => m.content),
    [...lines.flat(), "好可愛喔"],
  );
  assert.doesNotMatch(instructions, /被誇有點靦腆，還想聽|親近就直接表達/);
});
