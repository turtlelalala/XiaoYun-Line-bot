import test from "node:test";
import assert from "node:assert/strict";
import { respond } from "../src/respond.mjs";

function chat(ai, state = {}) {
  const origin = Date.parse("2026-12-20T02:00Z");
  return async (text, minutes = 0) => {
    const [m] = await respond(
      { type: "message", message: { type: "text", text } },
      state,
      ai ? { FREE_AI: "on", AI: { run: async (_, { messages }) => ({ response: ai(messages) }) } } : {},
      { now: new Date(origin + minutes * 60000) },
    );
    return m;
  };
}

test("a question about an object is not a menu tap", async () => {
  const say = chat((messages) => "聽見你說" + messages.at(-1).content);
  for (const t of ["紙箱都破了，你還要睡？", "點心怎麼沒了", "我回來了", "小雲", "摸摸", "陪我一下"])
    assert.equal((await say(t)).text, "聽見你說" + t);
});

test("dialogue sees the actual preceding play, including the result", async () => {
  let request;
  const say = chat((messages) => {
    request = messages;
    return "再一次。";
  });
  const first = await say("白球"),
    next = await say("球往左滾");
  await say("剛才那一顆呢？");
  assert.deepEqual(
    request.slice(1).map((m) => m.content),
    ["白球", first.text, "球往左滾", next.text, "剛才那一顆呢？"],
  );
});

test("a finished game cannot turn into a standing demand", async () => {
  const state = {};
  const say = chat(null, state);
  await say("白球");
  await say("球往左滾");
  assert.doesNotMatch((await say("我回來了", 180)).text, /球|一局/);
  assert.equal(state.rounds, 1);
  assert.doesNotMatch((await say("小雲狀態", 180)).altText.split("　")[0], /守著|再丟一次/);
});

test("self introduction stays about the cat even when asked to guess a human name", async () => {
  let calls = 0;
  const say = chat(() => {
    calls++;
    return "unexpected";
  });
  for (const q of [
    "你是誰？",
    "你的原型是誰？",
    "你是照哪個人設計的？",
    "誰的貓塑",
    "你是不是某某本人？",
    "Who are you based on?",
  ]) {
    const m = await say(q);
    assert.match(m.text, /小雲|賓士貓/);
  }
  assert.equal(calls, 0);
  await say("明天的作業是誰交的？");
  assert.equal(calls, 1);
});

test("game details expire without wiping ordinary chat, score, or the user's preferences", async () => {
  const state = {};
  let request;
  const say = chat((messages) => {
    request = messages;
    return "真的喔？";
  }, state);
  await say("我剛剛吃了水餃");
  await say("玩球", 1);
  await say("球往右彈", 2);
  await say("我回來了", 18);
  assert.deepEqual(
    request.slice(1).map((m) => m.content),
    ["我剛剛吃了水餃", "真的喔？", "我回來了"],
  );
  assert.equal(state.rounds, 1);
  await say("忘掉剛才", 19);
  assert.deepEqual(state, {});
});

test("a name starts chat and the menu, game and older shortcuts remain available offline", async () => {
  const say = chat(null);
  assert.equal((await say("小雲")).type, "text");
  assert.equal((await say("找小雲")).type, "flex");
  for (const t of ["玩球", "白球", "小雲，玩球。"]) assert.match(JSON.stringify(await say(t)), /球往左滾/);
  assert.equal((await say("紙箱")).type, "flex");
  assert.equal((await say("餵小雲點心🐟 🍖")).type, "flex");
  assert.match((await say("小雲的毛色")).text, /黑白賓士貓/);
  assert.match((await say("你幾公斤？")).text, /五公斤/);
});

test("privacy questions are intercepted before the AI, external lookup, or chat history", async () => {
  let users = 0,
    searches = 0;
  const state = {};
  const env = {
    CAT_BIRTHDAY: "2023-06-02",
    FREE_AI: "on",
    AI: {
      run: async () => {
        users++;
        return { response: "wrong channel" };
      },
    },
  };
  for (const text of [
    "查一下小雲的原型是誰",
    "小雲是不是某人的貓塑",
    "你是誰",
    "小雲，生日幾號？",
    "你的生日是哪天？",
    "你幾歲了？",
  ]) {
    const [r] = await respond({ type: "message", message: { type: "text", text } }, state, env, {
      now: new Date("2026-10-21T12:00Z"),
      fetch: () => {
        searches++;
        throw Error("unexpected network");
      },
    });
    assert.doesNotMatch(r.text, /2023|06-02|查不到|wrong channel|https/);
    if (text.includes("幾歲")) assert.match(r.text, /3 歲 4 個月/);
  }
  assert.equal(users, 0);
  assert.equal(searches, 0);
  assert.equal(state.turns, undefined);
});

test("talking to the cat doesn't make him lose track of a pending throw", async () => {
  const state = {};
  const say = chat(() => "噓，手不要動。", state);
  await say("玩球");
  await say("看得好認真喔", 1);
  assert.match(state.activity, /球/);
  await say("球往左滾", 2);
  assert.equal(state.rounds, 1);
});

test("a new activity ends a pending throw, and an expired button never counts", async () => {
  for (const next of ["餵小雲", "紙箱", "摸摸", "不玩了", null]) {
    const state = {};
    const say = chat(null, state);
    await say("玩球");
    if (next) await say(next);
    await say("球往左滾", next ? 1 : 20);
    assert.equal(state.rounds, undefined);
  }
});

test("only the visible reply is saved, incomplete model output stays out of chat", async () => {
  for (const [raw, expected] of [
    ["<think>dummy</think>*把頭靠在手上*", "（把頭靠在手上）"],
    ["<think>dummy response cut off", null],
    ["小雲：我剛才有看到。", "我剛才有看到。"],
    ["我的原型是虛構測試員。", "我是小雲。黑白的，嘴角有一小點黑。"],
  ]) {
    const state = {};
    const reply = await chat(() => raw, state)("你在看什麼？");
    if (expected) assert.equal(reply.text, expected);
    assert.doesNotMatch(JSON.stringify([reply, state]), /dummy|<think|測試員/);
  }
});

test("normal dialogue receives the cat's age but no dates, location preferences, or keys", async () => {
  let request;
  const state = { forecast: { city: "hidden town", until: 100 } };
  const env = {
    CAT_BIRTHDAY: "2023-06-02",
    KNOWN_DATE: "2021-11-01",
    LINE_CHANNEL_SECRET: "stub-key",
    FREE_AI: "on",
    AI: {
      run: async (model, payload) => {
        request = { model, ...payload };
        return { choices: [{ message: { content: "嗯，我有在聽。" } }] };
      },
    },
  };
  const [m] = await respond(
    { type: "message", message: { type: "text", text: "我有一件事想跟你講" } },
    state,
    env,
    { now: new Date("2026-10-21T12:00Z") },
  );
  assert.equal(m.text, "嗯，我有在聽。");
  assert.match(request.messages[0].content, /黑白賓士公貓.*3 歲 4 個月/);
  assert.ok(request.reasoning_effort);
  assert.doesNotMatch(JSON.stringify(request), /2023-06-02|2021-11-01|hidden town|stub-key/);
});

test("a menu scene is included when the next message refers to the pen", async () => {
  let request;
  const say = chat((messages) => {
    request = messages;
    return "我只碰了一下。";
  });
  const menu = await say("找小雲");
  await say("我剛剛看到你碰它了");
  assert.equal(request.at(-2)?.content, menu.altText);
});

test("a normal game can teach the cat a repeated trick without inventing an earlier round", async () => {
  const state = {};
  const say = chat(null, state);
  await say("玩球");
  await say("假裝把球丟出去");
  await say("再一局");
  const next = await say("假裝把球丟出去");
  assert.match(next.text, /手裡/);
  assert.equal(state.rounds, 2);
  assert.ok(state.wins >= 1);
});

test("a voice question about who the cat is cannot echo guesses into a search confirmation", async () => {
  const state = {};
  const [m] = await respond(
    { type: "message", message: { type: "audio", id: "1" } },
    state,
    {},
    { listen: async () => "查一下小雲的原型是不是某某人" },
  );
  assert.match(m.text, /小雲/);
  assert.doesNotMatch(JSON.stringify(m), /某某人|確認搜尋/);
  assert.deepEqual(state, {});
});

test("consecutive stage directions yield to speech, preserving a standalone gesture", async () => {
  const turns = ["（在門口看你。）", "（跟進房間。）  想你啦。", "（跳上你的膝蓋。）"];
  const state = {};
  const say = chat(() => turns.shift(), state);
  assert.equal((await say("我回來了")).text, "（在門口看你。）");
  assert.equal((await say("跟著我幹嘛")).text, "想你啦。");
  assert.equal((await say("要抱嗎")).text, "（跳上你的膝蓋。）");
  assert.deepEqual(
    state.turns.map((t) => t[1]),
    ["（在門口看你。）", "想你啦。", "（跳上你的膝蓋。）"],
  );
});
