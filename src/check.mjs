import { calendarOnly } from "./brief.mjs";
import { weatherProbe, visionProbe } from "./preferences.mjs";
import { charge, prepareAI } from "./limits.mjs";
import { generate } from "./voice.mjs";
import { bubbles } from "./reactions.mjs";
import { townUrl } from "./forecast.mjs";
import { respond } from "./respond.mjs";
import { digest } from "./digest.mjs";
import { dateInTaipei } from "./calendar.mjs";
import { lineApi, pushAllowance } from "./line-api.mjs";

// A signed manual check uses the public day tile and a made-up conversation.
// It never reads a session or recipient. Only a boolean leaves the Worker.
export async function visionFixture(env, db) {
  const io = { now: new Date(), fetch };
  const iso = dateInTaipei(io.now);
  const cfg = prepareAI({ ...env, FREE_AI: "off", CAT_BIRTHDAY: "" }, io, db, "fixture", true);
  if (!io.reserve || !env.ASSETS) return false;
  const tile = await env.ASSETS.fetch(new Request("https://fixture.invalid/brief/dawn/day-26.png"));
  if (!tile.ok || !charge(db, "vision:" + iso, 1, 1, +io.now + 86400000)) return false;
  const photo =
    "data:image/png;base64," + btoa(String.fromCharCode(...new Uint8Array(await tile.arrayBuffer())));
  const state = {
    turns: [["抽到 18 換紙箱，抽到 26 換小魚乾。", "那你抽一張給我看。", null, "text", +io.now]],
  };
  const answer = await generate({
    t: "這張換到什麼？只回獎品名稱。",
    state,
    iso,
    hour: 9,
    photo,
    env: cfg,
    io,
  });
  return /魚乾/.test(answer) && !/紙箱/.test(answer);
}

export async function checkVision(env, fetcher = fetch) {
  const { ok } = await visionProbe(env.MORNING_ORIGIN, env.MORNING_KEY, fetcher);
  if (ok !== true) throw Error("vision unavailable");
  const messages = bubbles("抱抱嗎？", "要。\n\n我過去。", { count: 1 }, { sticker: "hug" });
  if (messages.length !== 3) throw Error("unexpected reply format");
  await lineApi(env, fetcher, "message/validate/reply", { messages });
}

// Check the deployed Worker, not the Node runner's copy of fetch.
export async function checkWeather(env, fetcher = fetch) {
  const main = await weatherProbe(env.MORNING_ORIGIN, env.MORNING_KEY, fetcher);
  const previews = main.guest ? [main, main.guest] : [main];
  const messages = previews.map(({ card, source }, i) => {
    if (
      !["中央氣象署", "Open-Meteo"].includes(source) ||
      card?.type !== "flex" ||
      card.contents?.type !== (i ? "bubble" : "carousel")
    )
      throw Error("missing live weather card");
    return card;
  });
  await lineApi(env, fetcher, "message/validate/push", { messages });
  return previews.map((p) => p.source).join(" / ");
}

// Operator-triggered validation only. No message is sent to a LINE user.
// Never print provider bodies, the callback URL, channel details or quota counts.
export async function validate(env, io = { fetch }, probe = false) {
  const available = await pushAllowance(env, io.fetch);
  const request = (op, body) => lineApi(env, io.fetch, op, body);
  const date = dateInTaipei(io.now);
  // Exercise full cards during a weather outage, too. Never send the fixture.
  const example = (place, source, url, values) => ({
    place,
    source,
    url,
    min: 14,
    max: 16,
    degrees: "14–16°C",
    condition: "短暫雨",
    rain: 90,
    periods: values.map((rain, i) => ({ start: 6 + i * 3, end: 9 + i * 3, rain })),
  });
  const sample = {
    forecasts: new Map([
      ["台北", example("台北・信義區", "中央氣象署", townUrl("6300200"), [90, 80, 70, 60, 40, 20])],
      ["吉隆坡", example("吉隆坡", "Open-Meteo", "https://open-meteo.com/", [90, 10, 20, 85, 40, 20])],
    ]),
  };
  for (const cfg of [{}, { WEATHER_ONLY: true, CITY: "吉隆坡" }]) {
    const messages = await digest(
      date,
      { ...cfg, CAT_BIRTHDAY: date, PUBLIC_ORIGIN: env.MORNING_ORIGIN },
      sample,
    );
    if (messages[0].type !== "flex") throw Error("missing card");
    await request("message/validate/push", { messages });
  }
  await request("message/validate/push", {
    messages: [calendarOnly(date, 0, env.MORNING_ORIGIN, "", "台北")],
  });
  for (const items of [
    ["找小雲", "玩球", "餵小雲", "小雲的秘密", "小雲狀態"],
    ["功能", "台大行事曆", "台北天氣", "呼嚕", "更換城市"],
  ]) {
    const messages = [];
    for (const item of items) {
      const [message] = await respond(
        { type: "message", message: { type: "text", text: item } },
        {},
        { AUDIO_BASE_URL: "https://example.com" },
        io,
      );
      messages.push(message);
    }
    await request("message/validate/reply", { messages });
  }
  const spoken = [];
  for (const phrase of ["天氣設為台中。", "暫停早報", "清除記憶", "查一下天文新聞", "台大什麼時候放寒假？"]) {
    const [message] = await respond(
      { type: "message", message: { type: "audio", id: "sample" } },
      {},
      {},
      { ...io, listen: async () => phrase },
    );
    spoken.push(message);
  }
  await request("message/validate/reply", { messages: spoken });
  if (probe) {
    const hook = await request("channel/webhook/endpoint");
    if (!hook.active || !hook.endpoint?.startsWith("https://")) throw Error("inactive callback");
    const result = await request("channel/webhook/test", {});
    if (!result.success || Number(result.statusCode) !== 200) throw Error("webhook not ready");
  }
  return available ? "validated" : "validated-reply-only";
}
