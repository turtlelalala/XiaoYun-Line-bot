import { calendarOnly } from "./brief.mjs";
import { weatherProbe } from "./preferences.mjs";
import { townUrl } from "./forecast.mjs";
import { respond } from "./respond.mjs";
import { digest } from "./digest.mjs";
import { dateInTaipei } from "./calendar.mjs";
import { lineApi, pushAllowance } from "./line-api.mjs";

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
