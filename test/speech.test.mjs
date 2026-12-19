import test from "node:test";
import assert from "node:assert/strict";
import { respond } from "../src/respond.mjs";
import { handle, tables } from "../src/line.mjs";
import { DatabaseSync } from "node:sqlite";
const now = new Date("2026-12-19T15:17Z");
const say = (words, state = {}, extra = {}, type = "audio") =>
  respond(
    { type: "message", message: { type, id: "42", ...(type === "text" ? { text: words } : {}) } },
    state,
    {},
    { now, listen: async () => words, ...extra },
  );
test("Taiwan speech, bot vocatives and punctuation route to the actual weather and games", async () => {
  const fetch = async () =>
    Response.json({
      daily: {
        time: ["2026-12-20"],
        temperature_2m_min: [13],
        temperature_2m_max: [16],
        precipitation_probability_max: [99],
        weather_code: [61],
      },
    });
  for (const s of ["小雲，台北明天要帶傘嗎？", "小云,台北明天要带伞吗?", "小雲台北明天要帶傘嗎"]) {
    assert.match(JSON.stringify(await say(s, {}, { fetch })), /台北・信義區 12\/20.*99%/);
  }
  assert.match(
    JSON.stringify(await say("小雲，台北明天要帶傘嗎？", {}, { fetch }, "text")),
    /台北・信義區 12\/20/,
  );
  assert.match(JSON.stringify(await say("小芸 陪我一下。")), /靠近一點/);
  assert.match(JSON.stringify(await say("小雲，白球。")), /球往左滾/);
  assert.match(JSON.stringify(await say("台大什麼時候放寒假？")), /2026\/12\/28.*2027\/02\/19.*彈性週/);
  assert.doesNotMatch(JSON.stringify(await say("寒假作業好多啊！")), /台大|寒假開始/);
});
test("voice cannot change a city, push preference, clear history or initiate an external search by itself", async () => {
  const writes = [],
    state = { turns: [["already", "here"]] };
  const io = {
    setCity: (v) => writes.push(v),
    pause: (v) => writes.push(v),
    fetch: () => writes.push("external"),
  };
  for (const [heard, want] of [
    ["天氣設為台南。", "天氣設為台南"],
    ["天气设为台南。", "天氣設為台南"],
    ["暫停早報。", "暫停早報"],
    ["恢复早报", "恢復早報"],
    ["忘掉剛才。", "忘掉剛才"],
    ["清除地點", "清除地點"],
    ["查一下桌球新聞", "查一下 桌球新聞"],
  ]) {
    const [first] = await say(heard, state, io);
    assert.equal(first.quickReply?.items[0].action.text, want);
    assert.deepEqual(writes, []);
    assert.deepEqual(state.turns, [["already", "here"]]);
  }
  await say("天氣設為台南", state, io, "text");
  await say("暫停早報", state, io, "text");
  assert.deepEqual(writes, ["台南", true]);
  assert.match((await say("", state, io))[0].text, /聽清楚/);
});
test("Chinese speech model receives a public vocabulary only and asks before saving", async () => {
  const sql = new DatabaseSync(":memory:");
  const db = (q, ...args) => sql.prepare(q).all(...args);
  tables(db);
  const sent = [];
  const config = {
    FREE_AI: "on",
    LINE_CHANNEL_SECRET: "test",
    LINE_CHANNEL_ACCESS_TOKEN: "test",
    AI: {
      run: async (model, data) => {
        assert.equal(model, "@cf/openai/whisper-large-v3-turbo");
        assert.match(data.initial_prompt, /繁體中文.*小雲/);
        assert.equal(data.language, "zh");
        assert.equal(data.vad_filter, true);
        return { text: "天氣設為台南。" };
      },
    },
  };
  const fetch = async (url, req) => {
    if (url.includes("api-data")) return new Response("audio", { headers: { "Content-Type": "audio/mp4" } });
    assert.ok(url.endsWith("/reply"));
    sent.push(JSON.parse(req.body));
    return Response.json({});
  };
  await handle(
    {
      type: "message",
      webhookEventId: "heard",
      replyToken: "t",
      source: { type: "user", userId: "test" },
      message: { type: "audio", id: "37" },
    },
    config,
    db,
    fetch,
    now,
  );
  assert.equal(sent[0].messages[0].quickReply?.items[0].action.text, "天氣設為台南");
  assert.equal(db("SELECT * FROM preferences").length, 0);
  sql.close();
});
