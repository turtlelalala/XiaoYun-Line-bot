import { NTU, TAIPEI, upcoming, day } from "./calendar.mjs";
import { text, line, quick } from "./messages.mjs";
import { chartData, rainPlan } from "./rain.mjs";
import { hourText, townUrl } from "./forecast.mjs";
import { places } from "./places.mjs";

const sky = { ink: "#204563", soft: "#45617A", link: "#275684", wash: ["#C9E9FB", "#ECF6FF", "#EAE7FF"] };
const blush = { ink: "#69374C", soft: "#785467", link: "#8E405E", wash: ["#FFE2CA", "#FFF3EF", "#F6E7F7"] };
const box = (contents, props = {}) => ({ type: "box", layout: "vertical", contents, ...props });
const row = (contents, props = {}) => box(contents, { layout: "horizontal", alignItems: "center", ...props });
const copy = (s, size, color, props = {}) => line(s, { size, color, ...props });
const bold = { weight: "bold" },
  end = { align: "end" },
  center = { align: "center" };
const rule = (color) => ({ type: "separator", color });
const hairline = (color) => box([], { height: "1px", backgroundColor: color, flex: 1 });
const section = (label, color, border) =>
  row([hairline(border), copy(label, "xs", color, { flex: 0, ...bold, wrap: false }), hairline(border)], {
    spacing: "lg",
  });
const link = (label, uri) => ({ type: "uri", label, uri });
const week = (d) => "星期" + "日一二三四五六"[new Date(d + "T00:00Z").getUTCDay()];
const md = (d) => d.slice(5).replace("-", "/");
const radar = "https://www.cwa.gov.tw/V8/C/W/OBS_Radar.html";
function page(contents, { wash: [startColor, centerColor, endColor] }) {
  return {
    type: "bubble",
    size: "mega",
    body: box(contents, {
      backgroundColor: centerColor,
      background: { type: "linearGradient", angle: "154deg", startColor, centerColor, endColor },
      paddingAll: "20px",
      spacing: "lg",
      justifyContent: "space-between",
    }),
  };
}

// Use pre-typeset, public glyphs only. Names, locations and dates never enter a rendering service.
const lettering = (origin, name, aspectRatio, flex) => ({
  type: "image",
  url: origin + "/brief/dawn/" + name + ".png",
  size: "full",
  aspectMode: "fit",
  aspectRatio,
  flex,
});
function heading(origin, name, date) {
  const calendar = name === "diary";
  const colors = calendar ? blush : sky;
  const title = origin
    ? lettering(origin, name, "4:1", 11)
    : copy(calendar ? "小雲日曆" : "天氣預報", "19px", colors.ink, { ...bold, flex: 11 });
  return row([title, copy(date, "13px", colors.soft, { ...end, flex: 10 })]);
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
  const dense = data.length > 6;
  const sharedUnit = dense || (data.length === 6 && data.some((p) => p.rain === 100));
  const bars = data.map(({ start, rain }) => {
    const high = rain >= 60;
    const fill = high ? "#397FB1" : rain >= 30 ? "#7DAECB" : "#A6BBDC";
    return box(
      [
        box(
          [
            copy(rain + (sharedUnit ? "" : "%"), dense ? "11px" : "12px", high ? sky.ink : sky.soft, {
              ...center,
              ...(high ? bold : {}),
              wrap: false,
              adjustMode: "shrink-to-fit",
            }),
            box([], {
              height: Math.max(2, Math.round(rain * 0.32)) + "px",
              cornerRadius: "4px",
              backgroundColor: fill,
              ...(high
                ? {
                    background: {
                      type: "linearGradient",
                      angle: "180deg",
                      startColor: fill,
                      endColor: "#659FCB",
                    },
                  }
                : {}),
            }),
          ],
          { height: "54px", justifyContent: "flex-end", spacing: "sm" },
        ),
        copy(hourText(start) + (dense ? "" : "時"), "11px", sky.soft, center),
      ],
      { flex: 1, spacing: "xs" },
    );
  });
  return [
    box(
      [
        section(label + (sharedUnit ? "（%）" : ""), sky.soft, "#BBCCE1"),
        row(bars, { spacing: dense ? "2px" : "6px" }),
      ],
      {
        spacing: "md",
      },
    ),
  ];
}

function headline(value, origin) {
  const single = /^(\d\d):00–(\d\d):00$/.exec(value);
  if (origin && single) {
    return row(
      [
        lettering(origin, "hour-" + single[1], "5:2", 10),
        box([], { height: "2px", backgroundColor: "#5A849F", flex: 2 }),
        lettering(origin, "hour-" + single[2], "5:2", 10),
      ],
      { spacing: "sm" },
    );
  }
  const count = value.split("\n").length;
  return copy(
    value.replaceAll("–", " – "),
    count > 2 ? "20px" : count === 2 ? "25px" : single ? "27px" : "31px",
    sky.ink,
    {
      ...bold,
      ...center,
      adjustMode: "shrink-to-fit",
    },
  );
}

function forecastPage(date, w, plan, clothes, origin) {
  return page(
    [
      heading(origin, /雨/.test(w.condition) ? "rain" : "weather", md(date) + "  " + week(date)),
      row(
        [
          copy(w.place, "13px", sky.ink, { ...bold, flex: 0, wrap: false }),
          copy(w.condition, "13px", sky.soft, { ...end, adjustMode: "shrink-to-fit" }),
          copy(w.degrees, "16px", sky.ink, {
            ...bold,
            ...end,
            flex: 0,
            wrap: false,
            adjustMode: "shrink-to-fit",
          }),
        ],
        { spacing: "6px" },
      ),
      rule("#BBD4E7"),
      box(
        [
          copy(plan.label, "sm", sky.soft, center),
          headline(plan.headline, origin),
          ...(plan.detail ? [copy(plan.detail, "sm", sky.ink, center)] : []),
          ...(clothes ? [copy(clothes, "sm", sky.ink, center)] : []),
        ],
        { spacing: "sm" },
      ),
      ...chart(w),
      rule("#C0CBE3"),
      row([
        copy(w.source + " ↗", "xs", sky.link, { action: link("看預報", w.url) }),
        ...(w.source === "中央氣象署"
          ? [copy("看雷達回波 ↗", "xs", sky.link, { ...end, action: link("看雷達回波", radar) })]
          : []),
      ]),
    ],
    sky,
  );
}

function calendarPage(date, days, origin, notice) {
  const month = Number(date.slice(5, 7)),
    lunarDay = lunar(date);
  const events = upcoming(date).map((d, index) => {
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
      copy(md(d.date) + span, "sm", blush.soft, { flex: 5 }),
      copy(name, "15px", blush.ink, { flex: 8, ...(index === 0 ? bold : {}) }),
    ]);
  });
  const today = day(date);
  const special = notice.startsWith("明天起")
    ? ""
    : notice || today.campus.filter((v) => v.includes("考週")).join("、");
  const numeral = date.slice(8);
  return page(
    [
      heading(origin, "diary", date.slice(0, 4) + " 年 " + month + " 月"),
      row([
        origin
          ? lettering(origin, "day-" + numeral, "55:38", 5)
          : copy(numeral, "72px", blush.link, { flex: 5 }),
        box(
          [
            copy(week(date), "23px", blush.ink, { ...bold, ...end }),
            ...(lunarDay ? [copy(lunarDay, "sm", blush.soft, end)] : []),
          ],
          { flex: 7, spacing: "xs" },
        ),
      ]),
      ...(special ? [copy(special, "sm", blush.link, bold)] : []),
      section("近期日程", blush.link, "#E4C9CE"),
      box(events.length ? events : [copy("請看最新行事曆", "sm", blush.ink)], { spacing: "md" }),
      rule("#E2CBDD"),
      row([
        copy(days ? "🐾  認識第 " + days + " 天" : "台北時間", "xs", blush.soft, { flex: 6 }),
        copy("台大行事曆 ↗", "xs", blush.link, { ...end, flex: 5, action: link("台大行事曆", NTU) }),
      ]),
    ],
    blush,
  );
}
export function brief({ date, w, calendar = false, days, origin, notice = "", clothes = "" }) {
  const plan = rainPlan(w);
  const main = forecastPage(date, w, plan, clothes, origin);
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
