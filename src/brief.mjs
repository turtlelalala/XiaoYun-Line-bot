import { NTU, TAIPEI, upcoming, day } from "./calendar.mjs";
import { text, line, quick } from "./messages.mjs";
import { chartData, rainPlan } from "./rain.mjs";
import { hourText, townUrl } from "./forecast.mjs";
import { places } from "./places.mjs";

const ink = "#1E2342",
  blue = "#2639BB",
  paper = "#FFF7E6",
  white = "#FFFFFF",
  mist = "#D8E5FF",
  lemon = "#FFEC90";
const box = (contents, props = {}) => ({ type: "box", layout: "vertical", contents, ...props });
const row = (contents, props = {}) => box(contents, { layout: "horizontal", alignItems: "center", ...props });
const copy = (s, size, color, props = {}) => line(s, { size, color, ...props });
const bold = { weight: "bold" },
  end = { align: "end" },
  center = { align: "center" };
const rule = (color) => ({ type: "separator", color });
const link = (label, uri) => ({ type: "uri", label, uri });
const week = (d) => "星期" + "日一二三四五六"[new Date(d + "T00:00Z").getUTCDay()];
const md = (d) => d.slice(5).replace("-", "/");
const radar = "https://www.cwa.gov.tw/V8/C/W/OBS_Radar.html";
function page(contents, backgroundColor, props = {}) {
  return {
    type: "bubble",
    size: "mega",
    body: box(contents, {
      backgroundColor,
      paddingAll: "20px",
      spacing: "lg",
      justifyContent: "space-between",
      ...props,
    }),
  };
}
function lunar(date) {
  try {
    const fmt = new Intl.DateTimeFormat("zh-TW-u-ca-chinese", {
      month: "long",
      day: "numeric",
      timeZone: TAIPEI,
    });
    if (fmt.resolvedOptions().calendar !== "chinese") return "";
    const parts = Object.fromEntries(
      fmt.formatToParts(new Date(date + "T04:00Z")).map((p) => [p.type, p.value]),
    );
    const days = "一二三四五六七八九十",
      n = Number(parts.day);
    if (!parts.month || !(n >= 1 && n <= 30)) return "";
    const label =
      n === 20
        ? "二十"
        : n === 30
          ? "三十"
          : ["初", "十", "廿"][Math.floor((n - 1) / 10)] + days[(n - 1) % 10];
    return "農曆" + parts.month + label;
  } catch {
    return "";
  }
}

function chart(w) {
  const data = chartData(w.periods);
  if (data.length < 3) return [];
  const label =
    (w.source === "Open-Meteo" ? "每三小時最高" : "分時") +
    (/雪/.test(w.condition) ? "降雪" : "降雨") +
    "機率";
  return [
    box(
      [
        row([
          copy(label, "xs", mist, { flex: 7 }),
          copy("最高 " + Math.max(...data.map((p) => p.rain)) + "%", "xs", mist, { ...end, flex: 4 }),
        ]),
        row(
          data.map(({ start, rain }) =>
            box(
              [
                box(
                  [
                    box([], {
                      height: Math.max(2, Math.round(rain * 0.45)) + "px",
                      cornerRadius: "5px",
                      backgroundColor: rain >= 60 ? lemon : rain >= 30 ? "#AEC4FF" : "#849AED",
                    }),
                  ],
                  { height: "46px", justifyContent: "flex-end" },
                ),
                copy(hourText(start) + "時", "xs", white, { ...center }),
              ],
              { flex: 1, spacing: "sm" },
            ),
          ),
          { spacing: "sm" },
        ),
      ],
      { spacing: "md" },
    ),
  ];
}
function forecastPage(date, w, plan, clothes) {
  const cwa = w.source === "中央氣象署";
  const big = plan.headline.split("\n");
  return page(
    [
      row([
        copy(w.place, "sm", white, { ...bold, flex: 6 }),
        copy(md(date) + "  " + week(date), "sm", mist, { ...end, flex: 5 }),
      ]),
      box(
        [
          copy(plan.label, "md", mist, bold),
          copy(
            plan.headline.replaceAll("–", " – "),
            big.length > 2 ? "21px" : big.length === 2 ? "28px" : "33px",
            lemon,
            bold,
          ),
          ...(plan.detail ? [copy(plan.detail, "sm", white)] : []),
        ],
        { spacing: "xs" },
      ),
      ...chart(w),
      rule("#647ADB"),
      row([
        copy(w.condition, "md", white, { ...bold, flex: 5 }),
        copy(w.degrees, "xl", white, { ...bold, ...end, flex: 5 }),
      ]),
      ...(clothes ? [copy(clothes, "sm", white)] : []),
      row([
        copy(w.source + " ↗", "xs", mist, { action: link("看預報", w.url) }),
        ...(cwa
          ? [copy("看雷達回波 ↗", "xs", white, { ...bold, ...end, action: link("看雷達回波", radar) })]
          : []),
      ]),
    ],
    blue,
    { background: { type: "linearGradient", angle: "155deg", startColor: "#374DDA", endColor: "#18266F" } },
  );
}

function calendarPage(date, days, origin, notice) {
  const month = Number(date.slice(5, 7)),
    lunarDay = lunar(date);
  const title = origin
    ? {
        type: "image",
        url: origin + "/brief/calendar.png",
        size: "full",
        aspectRatio: "4:1",
        aspectMode: "fit",
        flex: 5,
      }
    : copy("小雲日曆", "xl", ink, { ...bold, flex: 5 });
  const events = upcoming(date).map((d) => {
    const names = [d.holiday, ...d.start.map((v) => v.split("，")[0])].filter(Boolean);
    const name =
      d.holiday && d.start.length
        ? [d.holiday, "台大" + names.slice(1).join("、")].join("、")
        : (d.start.length ? "台大" : "") + names.join("、");
    const span =
      d.termEnd && d.start.length === 1 && d.date.slice(0, 7) === d.termEnd.slice(0, 7)
        ? "–" + d.termEnd.slice(8)
        : d.termEnd
          ? " 起"
          : "";
    return row([
      copy(md(d.date) + span, "sm", "#6A5D57", { flex: 5 }),
      copy(name, "sm", ink, { ...bold, flex: 8 }),
    ]);
  });
  const today = day(date);
  const special = notice.startsWith("明天起")
    ? ""
    : notice || today.campus.filter((v) => v.includes("考週")).join("、");
  return page(
    [
      row([title, copy(date.slice(0, 4) + " 年 " + month + " 月", "sm", ink, { ...end, flex: 6 })]),
      row([
        copy(date.slice(8), "76px", "#C63F25", { ...bold, flex: 6 }),
        box(
          [
            copy(week(date), "xl", ink, { ...bold, ...end }),
            ...(lunarDay ? [copy(lunarDay, "sm", "#6A5D57", end)] : []),
          ],
          { flex: 6, spacing: "xs" },
        ),
      ]),
      ...(special ? [copy(special, "sm", "#B33D24", bold)] : []),
      rule("#DCCEB8"),
      box(
        [
          copy("近期日程", "xs", "#985037", bold),
          ...(events.length ? events : [copy("請看最新行事曆", "sm", ink)]),
        ],
        { spacing: "md" },
      ),
      rule("#DCCEB8"),
      row([
        copy(days ? "🐾  認識第 " + days + " 天" : "🐾", "xs", "#6A5D57", { flex: 6 }),
        copy("台大行事曆 ↗", "xs", blue, { ...bold, ...end, flex: 5, action: link("台大行事曆", NTU) }),
      ]),
    ],
    paper,
  );
}
export function brief({ date, w, calendar = false, days, origin, notice = "", clothes = "" }) {
  const plan = rainPlan(w);
  const main = forecastPage(date, w, plan, clothes);
  const contents = calendar
    ? { type: "carousel", contents: [main, calendarPage(date, days, origin, notice)] }
    : main;
  const altText = [
    w.place + " " + md(date),
    plan.label.includes("時段")
      ? plan.headline.replaceAll("\n", "、") + " " + plan.label.replace("的時段", "")
      : plan.label + " " + plan.headline,
    plan.detail,
    w.degrees,
    notice,
    clothes,
    w.source,
  ]
    .filter(Boolean)
    .join("　")
    .slice(0, 380);
  return quick({ type: "flex", altText, contents }, [
    ["明天呢", "明天天氣"],
    ["更換城市"],
    ...(calendar ? [["找小雲", "找小雲"]] : []),
  ]);
}
export function calendarOnly(date, days, origin, notice, city) {
  const id = places[city]?.[2];
  return quick(
    {
      type: "flex",
      altText: ["小雲日曆", md(date), notice].filter(Boolean).join("　"),
      contents: calendarPage(date, days, origin, notice),
    },
    [
      ["再查天氣", "我的天氣"],
      [id ? "中央氣象署" : "Open-Meteo", { type: "uri", uri: id ? townUrl(id) : "https://open-meteo.com/" }],
    ],
  );
}
export function missingWeather(city) {
  const id = places[city]?.[2];
  const source = id ? "中央氣象署\n" + townUrl(id) : "https://open-meteo.com/";
  return text(city + "的預報暫時沒拿到。\n" + source);
}
