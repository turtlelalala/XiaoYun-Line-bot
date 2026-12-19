import { dateInTaipei, day, birthday, NTU } from "./calendar.mjs";
import { cityName } from "./places.mjs";
import { forecast, text } from "./cat.mjs";

const lines = [
  "（把半個枕頭空出來。）\n再五分鐘。這次我算。",
  "你左邊那隻襪子，在沙發下面。\n我怎麼知道的先不要問。",
  "（前腳踩著你的拖鞋，慢慢打完一個哈欠。）",
  "剛剛那隻鳥又來了。我往左挪一點，你看得到嗎？",
  "紙箱借我到晚上。你裡面那個東西我沒有要。",
  "（門一開，立刻倒在最窄的地方。）",
  "今天第一球你發。\n（嘴裡還叼著球。）",
  "（把昨天沒接到的白球，推到你腳背上。）",
  "袋子開小一點。上次頭進去，鬍子卡住了。",
  "窗邊這塊剛曬熱。你可以摸，不能坐。",
  "我有去叫你。你翻身，我就又睡了。",
  "（跑過去。又跑回來，等你跟上。）",
  "你把手伸過來一下。\n（在掌心裡蹭了兩圈，走了。）",
  "鉛筆有六支。現在桌上還有五支。",
  "（兩顆眼睛從毯子下面亮起來。）你先別開燈。",
  "今天換你躲。我數到三就去找。\n一、三。",
  "不好意思，你放包包的地方，剛剛有貓了。",
];
export function occasion(date, env = {}) {
  const d = day(date);
  return [
    d.holiday,
    ...d.start.map((item) => "台大" + item),
    birthday(date, env.CAT_BIRTHDAY).isBirthday ? "小雲生日" : "",
    /^\d{4}-\d\d-\d\d$/.test(env.KNOWN_DATE || "") && date.slice(5) === env.KNOWN_DATE.slice(5)
      ? "相遇紀念日"
      : "",
  ].filter(Boolean);
}
export async function digest(date, env = {}, io = { fetch }) {
  const names = env.WEATHER_ONLY ? [] : occasion(date, env);
  const city = cityName(env.CITY);
  const notes = [];
  try {
    const w = await forecast(date, io, city);
    notes.push(w.summary, w.forecast + "　/ Open-Meteo");
    if (w.byTime) notes.push(w.byTime);
    if (w.rain >= 60) notes.push("傘放鞋子旁邊。你出門會看到。");
  } catch {
    notes.push("今天沒拿到" + city + "的預報。");
  }
  if (names.length) notes.push(names.join("、"));
  const count = Math.floor(Date.parse(date + "T00:00Z") / 86400000);
  const copy = names.includes("小雲生日")
    ? "蠟燭可以少一點。魚不用。"
    : names.some((n) => n.includes("考週"))
      ? "（把下巴從書上挪開。）這頁給你。"
      : lines[(count + Math.floor(count / 17)) % lines.length];
  return [
    {
      ...text(notes.join("\n") + "\n\n" + copy),
      quickReply: {
        items: [
          { type: "action", action: { type: "message", label: "找白球", text: "白球" } },
          { type: "action", action: { type: "message", label: "明天呢", text: "明天天氣" } },
          { type: "action", action: { type: "message", label: "更換城市", text: "更換城市" } },
          ...(env.WEATHER_ONLY
            ? []
            : [{ type: "action", action: { type: "uri", label: "台大行事曆", uri: NTU } }]),
          { type: "action", action: { type: "uri", label: "天氣來源", uri: "https://open-meteo.com/" } },
        ],
      },
    },
  ];
}
const base = "https://api.line.me/v2/bot/";
async function api(endpoint, env, io, payload, extra = {}) {
  const res = await io.fetch(base + endpoint, {
    method: payload ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
      "Content-Type": "application/json",
      ...extra,
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
    signal: AbortSignal.timeout(7000),
    redirect: "manual",
  });
  if (res.status === 409 && res.headers.has("x-line-accepted-request-id")) return { duplicate: true };
  if (!res.ok) throw Error("LINE rejected request");
  return res.json();
}
export async function retryKey(date) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode("xiaoyun-digest-v2-" + date)),
  );
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), (v) => v.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
export async function withinQuota(env, io) {
  const q = await api("message/quota", env, io);
  if (
    q?.type !== "limited" ||
    !Number.isInteger(q?.value) ||
    q.value <= 0 ||
    (q.value > 200 && q.value !== 500)
  )
    return false;
  const current = await api("message/quota/consumption", env, io);
  return (
    Number.isInteger(current?.totalUsage) &&
    current.totalUsage >= 0 &&
    current.totalUsage < Math.min(q.value, 100) - 5
  );
}
export async function run(env, io = { fetch }, now = new Date()) {
  const date = dateInTaipei(now);
  if (env.ACTION === "verify") {
    if (!env.LINE_CHANNEL_ACCESS_TOKEN || !/^U[0-9a-f]{32}$/i.test(env.YOUR_LINE_USER_ID || ""))
      throw Error("missing settings");
    const info = await api("info", env, io);
    if (!/小[雲昀]|xiao.?yun/i.test(info.displayName || "")) throw Error("unexpected account");
    const owner = await api("profile/" + env.YOUR_LINE_USER_ID, env, io);
    if (owner.userId !== env.YOUR_LINE_USER_ID) throw Error("recipient does not match");
    const messages = await digest(date, { WEATHER_ONLY: env.WEATHER_ONLY }, io);
    await api("message/validate/push", env, io, { messages });
    return (await withinQuota(env, io)) ? "validated" : "validated-reply-only";
  }
  if (env.ACTION !== "scheduled" || !["daily", "holidays"].includes(env.PUSH_MODE)) return "off";
  if (!env.LINE_CHANNEL_ACCESS_TOKEN || !/^U[0-9a-f]{32}$/i.test(env.YOUR_LINE_USER_ID || ""))
    return "missing-settings";
  const hour = (now.getUTCHours() + 8) % 24;
  if (hour < 8 || hour >= 12) return "outside-window";
  if (env.PUSH_MODE === "holidays" && !occasion(date, env).length) return "normal-day";
  const info = await api("info", env, io);
  if (!/小[雲昀]|xiao.?yun/i.test(info.displayName || "")) throw Error("unexpected account");
  if (!(await withinQuota(env, io))) return "quota-guard";
  const messages = await digest(date, env, io);
  if (io.canSend && !(await io.canSend())) return "cancelled";
  const result = await api(
    "message/push",
    env,
    io,
    { to: env.YOUR_LINE_USER_ID, messages },
    { "X-Line-Retry-Key": await retryKey(date + (env.WEATHER_ONLY ? "-weather" : "")) },
  );
  return result.duplicate ? "duplicate" : "accepted";
}
