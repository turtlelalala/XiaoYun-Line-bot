import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { respond } from "../src/respond.mjs";
import { handle, tables } from "../src/line.mjs";

function conversation(run, hour = 2, state = {}) {
  const env = { FREE_AI: "on", AI: { run } };
  const now = new Date(Date.UTC(2027, 0, 1, hour - 8));
  return async (text) => {
    const [message] = await respond({ type: "message", message: { type: "text", text } }, state, env, {
      now,
    });
    return message.text || message.altText;
  };
}

test("offline, empty, and stuck models still answer affectionate follow-ups by day or night", async () => {
  for (const hour of [2, 14]) {
    for (const run of [
      async () => null,
      async () => {
        throw Error("unavailable");
      },
      async () => ({ response: "我在聽，你繼續說。" }),
      async () => ({ choices: [{ finish_reason: "length", message: { content: "不完整" } }] }),
    ]) {
      const say = conversation(run, hour);
      const answers = [];
      for (const t of ["好喜歡你喔", "你怎麼這麼可愛", "對啊", "可以親一下嗎？", "要不要親親", "要不要啦？"])
        answers.push(await say(t));
      assert.equal(new Set(answers).size, answers.length);
      assert.doesNotMatch(answers.join(""), /繼續[說講]|我有聽到|耳朵轉|不完整/);
      for (const a of answers.slice(-3)) assert.match(a, /親|好呀|要啊|要啦|額頭|鼻子/);
    }
  }
});

test("honor a change of mind and don't carry a previous invitation across unrelated topics", async () => {
  const say = conversation(async () => null);
  await say("抱抱好嗎");
  assert.doesNotMatch(await say("先不要抱也不要親了"), /過來|再親|再抱|要啦|靠過去/);
  await say("去睡覺");
  assert.doesNotMatch(await say("要不要呢？"), /親|抱抱/);
});

test("reject alternating model filler and omit legacy filler when inference recovers", async () => {
  const state = {
    turns: [
      ["嗨", "我有聽到。"],
      ["在嗎", "（眼睛還閉著，耳朵轉了過來。）"],
    ],
  };
  let request;
  const queue = ["我有聽到！", "我在聽，你繼續說。", "嗯，我在聽。", "我有一點想吃魚。"];
  const say = conversation(
    async (_, body) => {
      request = body;
      return { response: queue.shift() };
    },
    12,
    state,
  );
  assert.match(await say("來親一個"), /親|額頭|鼻子/);
  assert.doesNotMatch(await say("要不要親一下？"), /我在聽/);
  assert.doesNotMatch(await say("那抱抱呢"), /我在聽/);
  assert.equal(await say("你想吃什麼"), "我有一點想吃魚。");
  assert.doesNotMatch(JSON.stringify(request.messages), /耳朵轉|我有聽到|你繼續說/);
});

function inbox(run) {
  const conn = new DatabaseSync(":memory:");
  const db = (q, ...args) => conn.prepare(q).all(...args);
  tables(db);
  const env = { LINE_CHANNEL_ACCESS_TOKEN: "test", LINE_CHANNEL_SECRET: "test", FREE_AI: "on", AI: { run } };
  let seq = 0,
    result;
  const fetcher = async (url, req) => {
    assert.equal(url, "https://api.line.me/v2/bot/message/reply");
    result = JSON.parse(req.body).messages[0];
    return new Response("{}");
  };
  const send = async (text, stamp = "2027-01-01T07:59:20+08:00", userId = "A") => {
    const e = {
      type: "message",
      webhookEventId: String(++seq),
      source: { type: "user", userId },
      replyToken: "test",
      message: { type: "text", text },
    };
    assert.equal(await handle(e, env, db, fetcher, new Date(stamp)), "replied");
    return result;
  };
  return { db, send };
}

test("daily exhaustion is shared, never copied into chat, and retried at 08:00 Taipei", async () => {
  let calls = 0,
    context;
  const { send, db } = inbox(async (_, data) => {
    if (++calls === 1)
      throw Error(
        "AiError: 4006: you have used up your daily free allocation of 10,000 neurons [provider details]",
      );
    context = data.messages;
    return { response: "我們剛才聊到紙袋。" };
  });
  const notice = await send("紙袋為什麼會響");
  assert.match(notice.text, /額度.*暫時/);
  assert.doesNotMatch(notice.text, /8 點|明天|已用完/);
  assert.doesNotMatch(JSON.stringify(db("SELECT * FROM sessions")), /provider details/);
  assert.match((await send("想不想親一下")).text, /親|好呀|要|額頭/);
  assert.equal((await send("紙箱", undefined, "B")).type, "flex");
  assert.match((await send("還能聊嗎", undefined, "B")).text, /額度/);
  assert.equal(calls, 1);
  assert.equal((await send("前面聊到哪了", "2027-01-01T08:00:01+08:00")).text, "我們剛才聊到紙袋。");
  assert.equal(calls, 2);
  assert.doesNotMatch(JSON.stringify(context), /額度|provider details|4006/);
});

test("a daily rejection only pauses on-demand use briefly, even with an old reset marker", async () => {
  let calls = 0;
  const { send, db } = inbox(async () => {
    if (++calls === 1) throw Object.assign(Error("account limited"), { code: 4006 });
    return { response: "這邊有一隻小蟲。" };
  });
  const now = Date.parse("2027-01-01T14:57:00+08:00");
  db("INSERT INTO meter VALUES('free-limit',1,?)", Date.parse("2027-01-02T08:00:00+08:00"));
  assert.match((await send("你在想什麼", now)).text, /額度/);
  assert.equal(calls, 1);
  assert.doesNotMatch((await send("寶貝貓咪", now + 60000)).text, /額度|重試|接上/);
  assert.equal(calls, 1);
  assert.match((await send("窗外有誰", now + 600000)).text, /小蟲/);
  assert.equal(calls, 2);
});

test("compound nicknames stay conversational without a model, full questions stay questions", async () => {
  const { localAnswer } = await import("../src/offline.mjs");
  for (const t of ["寶寶貓貓", "貓咪寶貝", "小雲寶貝呀🩷", "貓貓寶貝小雲！"]) {
    const reply = localAnswer(t);
    assert.ok(reply);
    assert.notEqual(localAnswer(t, [[t, reply]]), reply);
  }
  assert.equal(localAnswer("貓貓怎麼都不吃飯？"), undefined);
});

test("ordinary 429 is transient and a menu tap never counts toward AI use", async () => {
  let n = 0;
  const { send, db } = inbox(async () => {
    if (++n === 1) throw Error("429 too many requests");
    return { response: "窗台那邊有隻鳥。" };
  });
  await send("功能");
  await send("玩球");
  assert.equal(db("SELECT * FROM meter WHERE id LIKE 'daily:%'").length, 0);
  await send("外面有誰");
  assert.equal((await send("外面有誰")).text, "窗台那邊有隻鳥。");
  assert.equal(n, 2);
});

test("inference stops at the per-chat limit and starts again at Taipei midnight", async () => {
  let count = 0;
  const { send, db } = inbox(async () => ({ response: "回覆第" + ++count + "次。" }));
  const before = "2027-01-01T23:59:00+08:00";
  await send("外面有誰呢", before);
  db("UPDATE meter SET amount=179 WHERE id LIKE 'daily:%'");
  await send("玩球", before);
  assert.equal((await send("你喜歡球嗎", before)).text, "回覆第2次。");
  assert.match((await send("剛才在做什麼", before)).text, /午夜/);
  assert.equal((await send("你在做什麼", before, "B")).text, "回覆第3次。");
  assert.equal((await send("剛才在做什麼", "2027-01-02T00:00:01+08:00")).text, "回覆第4次。");
});

test("the fallback model starts fresh after 30 minutes and never assumes undated actions are current", async () => {
  const at = Date.parse("2027-01-01T15:00:00+08:00");
  const state = {
    turns: [
      ["開門了", "正在等你。", null, "text"],
      ["一會見", "守在門口。", null, "text", at - 30 * 60000],
    ],
  };
  const sent = [];
  const say = conversation(
    async (_, { messages }) => {
      sent.push(messages);
      return { response: sent.length === 1 ? "守在門口。" : "你說開門了。" };
    },
    15,
    state,
  );
  assert.equal(await say("在哪呢"), "守在門口。");
  assert.equal(sent[0].length, 2);
  await say("記得我之前說了什麼嗎");
  assert.match(sent[1][1].content, /時間不詳.*開門了/s);
  assert.match(sent[1][3].content, /14:30.*一會見/s);
  assert.equal(sent[1].at(-2).content, "守在門口。");
});

test("petting history drops the old metaphor but keeps actual gloves, photos and the original turns intact", async () => {
  const turns = [
    ["我買了什麼？", "一副白手套。", null, "photo"],
    ["白手套戴起來如何？", "白手套有點大。", null, "text"],
    ["翻過來讓我揉肚子", "（伸出白手套擋住）", null, "text"],
  ];
  for (const pair of turns) pair.push(Date.parse("2027-01-01T14:59:00+08:00"));
  const original = structuredClone(turns);
  let sent;
  const say = conversation(
    async (_, { messages }) => {
      sent = messages;
      return { response: "你摸下巴就好。" };
    },
    15,
    { turns },
  );
  assert.equal(await say("一下也不行？"), "你摸下巴就好。");
  assert.doesNotMatch(sent[0].content + sent.at(-2).content, /白手套/);
  assert.match(sent.at(-2).content, /擋住/);
  assert.deepEqual(
    sent.slice(1, 5).map((m) => m.content),
    original.slice(0, 2).flatMap((t) => t.slice(0, 2)),
  );
  assert.deepEqual(turns, original);
});

test("an offline cat can keep its belly to itself and still welcome ordinary chin scratches", async () => {
  const { localAnswer } = await import("../src/offline.mjs");
  const turns = [];
  for (const q of ["你的肚皮", "可以摸嗎", "再摸一下嘛"]) {
    const a = localAnswer(q, turns);
    assert.ok(a && !turns.some(([, old]) => old === a));
    assert.doesNotMatch(a, /輕輕摸|再摸一下|白手套/);
    turns.push([q, a]);
  }
  assert.doesNotMatch(localAnswer("不要摸了", turns), /下巴|摸一下/);
  assert.equal(localAnswer("我肚子痛"), undefined);
  assert.doesNotMatch(localAnswer("摸摸下巴", turns), /肚/);
});

test("a nickname, praise and a second invitation do not all ask for more affection offline", async () => {
  const say = conversation(null);
  assert.doesNotMatch(await say("小雲寶貝"), /沒接上|再試|親|抱|最喜歡/);
  assert.doesNotMatch(await say("你今天好可愛"), /再說|還想聽|親|抱|鑽/);
  assert.doesNotMatch(await say("對啊"), /再摸|親|抱/);
  await say("親一下嗎？");
  await say("還要親嗎");
  assert.match(await say("再親一下呢？"), /夠|洗臉|等|停|一次就好/);
  assert.match(await say("你愛我嗎"), /愛/);
});

test("teasing stays off when someone is upset and no reaction contradicts a refusal", async () => {
  const { bubbles } = await import("../src/reactions.mjs");
  const say = conversation(null);
  assert.doesNotMatch(await say("我很難過，你可以先不要逗我嗎"), /哈哈|囉嗦|嫌|你又/);
  for (const answer of ["先別抱，我在忙。", "我現在不想抱。", "抱夠了，換我洗臉。"]) {
    assert.deepEqual(bubbles("抱抱嘛", answer, { count: 4 }, { sticker: "hug" }), [
      { type: "text", text: answer },
    ]);
  }
});
