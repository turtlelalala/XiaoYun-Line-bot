import { places, cityName } from "./places.mjs";
// Dates from the published NTU 115 calendar and DGPA work calendars. Review before each new academic year.
export const NTU = "https://m.ntu.edu.tw/service/calendar/v30/calendar.html";
export const DGPA = "https://www.dgpa.gov.tw/information?pid=12983&uid=41";
export const TAIPEI = "Asia/Taipei";
export const dateInTaipei = (date = new Date()) =>
  new Date(date.valueOf() + 8 * 3600000).toISOString().slice(0, 10);
export const shift = (iso, delta) =>
  new Date(Date.parse(iso + "T00:00:00Z") + delta * 86400000).toISOString().slice(0, 10);
const TW = {
  "2026-01-01": "元旦",
  "2026-02-15": "小年夜",
  "2026-02-16": "除夕",
  "2026-02-17": "初一",
  "2026-02-18": "初二",
  "2026-02-19": "初三",
  "2026-02-20": "小年夜補假",
  "2026-02-27": "和平紀念日補假",
  "2026-02-28": "和平紀念日",
  "2026-04-03": "兒童節補假",
  "2026-04-04": "兒童節",
  "2026-04-05": "清明節",
  "2026-04-06": "清明節補假",
  "2026-05-01": "勞動節",
  "2026-06-19": "端午節",
  "2026-09-25": "中秋節",
  "2026-09-28": "教師節",
  "2026-10-09": "國慶日補假",
  "2026-10-10": "國慶日",
  "2026-10-25": "臺灣光復暨金門古寧頭大捷紀念日",
  "2026-10-26": "光復節補假",
  "2026-12-25": "行憲紀念日",
  "2027-01-01": "元旦",
  "2027-02-04": "小年夜",
  "2027-02-05": "除夕",
  "2027-02-06": "初一",
  "2027-02-07": "初二",
  "2027-02-08": "初三",
  "2027-02-09": "春節補假",
  "2027-02-10": "春節補假",
  "2027-02-28": "和平紀念日",
  "2027-03-01": "和平紀念日補假",
  "2027-04-04": "兒童節",
  "2027-04-05": "清明節",
  "2027-04-06": "兒童節補假",
  "2027-04-30": "勞動節補假",
  "2027-05-01": "勞動節",
  "2027-06-09": "端午節",
  "2027-09-15": "中秋節",
  "2027-09-28": "教師節",
  "2027-10-10": "國慶日",
  "2027-10-11": "國慶日補假",
  "2027-10-25": "臺灣光復暨金門古寧頭大捷紀念日",
  "2027-12-24": "行憲紀念日補假",
  "2027-12-25": "行憲紀念日",
  "2027-12-31": "元旦補假",
  "2028-01-01": "元旦",
};
const CAMPUS = [
  ["2026-09-07", "2026-09-07", "第一學期開始上課"],
  ["2026-10-26", "2026-10-30", "期中考週"],
  ["2026-11-15", "2026-11-15", "校慶"],
  ["2026-12-18", "2026-12-18", "第一學期上課結束"],
  ["2026-12-21", "2026-12-25", "期末考週"],
  ["2026-12-28", "2026-12-31", "彈性週，可能有補課或考試"],
  ["2026-12-28", "2027-02-19", "寒假"],
  ["2027-02-22", "2027-02-22", "第二學期開始上課"],
  ["2027-04-12", "2027-04-16", "期中考週"],
  ["2027-06-04", "2027-06-04", "第二學期上課結束"],
  ["2027-06-07", "2027-06-11", "期末考週"],
  ["2027-06-14", "2027-06-18", "彈性週，可能有補課或考試"],
  ["2027-06-14", "2027-09-03", "暑假"],
];

export function day(iso, extra = {}) {
  const matching = CAMPUS.filter(([start, end]) => start <= iso && end >= iso);
  return {
    date: iso,
    holiday: TW[iso] || "",
    campus: matching.map((r) => r[2]),
    start: matching.filter((r) => r[0] === iso).map((r) => r[2]),
    weekend: [0, 6].includes(new Date(iso + "T00:00Z").getUTCDay()),
    my: typeof extra[iso] === "string" ? extra[iso].slice(0, 55) : "",
    covered: iso >= "2026-09-07" && iso <= "2027-09-03",
  };
}
export function upcomingTerm(iso, question) {
  const label = question.match(/寒假|暑假|彈性週|期中考週|期末考週/)?.[0];
  if (
    !label ||
    !/什麼時候|哪時|幾號|何時|哪天|多久|幾天|幾月|到哪|到什麼|日期|時間|^(?:台大|臺大)?(寒假|暑假|彈性週|期中考週|期末考週)[？?]?$/.test(
      question,
    )
  )
    return "";
  const term = CAMPUS.find(([, end, name]) => end >= iso && name.startsWith(label));
  if (!term) return "下一次" + label + "還沒有收錄。請看台大行事曆。";
  const [start, end] = term;
  const overlap = CAMPUS.find(([a, b, name]) => name.startsWith("彈性週") && a <= end && b >= start);
  const date = (s) => s.replaceAll("-", "/");
  const note =
    overlap && label !== "彈性週"
      ? "\n" + date(overlap[0]) + " 至 " + date(overlap[1]) + " 也是彈性週，可能有補課或考試。"
      : "";
  return "台大" + label + "\n" + date(start) + " 至 " + date(end) + note + "\n各科安排依老師公告。";
}
export function calendarText(iso, extra = {}) {
  const d = day(iso, extra);
  const today = [
    d.holiday,
    d.weekend ? "週末" : "",
    ...d.campus.map((v) => "台大" + v),
    d.my ? "馬來西亞 " + d.my + "（台灣不一定放假）" : "",
  ].filter(Boolean);
  const next = [];
  for (let i = 1; i <= 120 && next.length < 3; i++) {
    const then = day(shift(iso, i), extra);
    const names = [
      then.holiday,
      ...then.start.map((v) => "台大" + v),
      then.my ? "馬來西亞 " + then.my : "",
    ].filter(Boolean);
    if (names.length) next.push(then.date.slice(5).replace("-", "/") + "　" + names.join("、"));
  }
  return [
    iso.replaceAll("-", "/") +
      "　" +
      (today.join("、") || (iso > "2028-01-01" ? "尚無新年度資料" : "沒有列為國定假日")),
    ...next,
    d.covered ? "各科考試和補課以老師公告為準。" : "這天超出台大 115 學年度資料範圍。",
  ].join("\n");
}
export function birthday(iso, born = "2024-08-17") {
  if (!/^\d{4}-\d\d-\d\d$/.test(born)) born = "2024-08-17";
  let n =
    (Number(iso.slice(0, 4)) - Number(born.slice(0, 4))) * 12 +
    Number(iso.slice(5, 7)) -
    Number(born.slice(5, 7)) -
    (iso.slice(8) < born.slice(8) ? 1 : 0);
  n = Math.max(0, n);
  return {
    age: Math.floor(n / 12) + " 歲" + (n % 12 ? " " + (n % 12) + " 個月" : ""),
    isBirthday: iso.slice(5) === born.slice(5),
  };
}
export function weatherUrl(city = "台北") {
  const [lat, lon] = places[cityName(city)];
  const p = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    timezone: TAIPEI,
    forecast_days: "2",
    current: "temperature_2m,apparent_temperature,weather_code",
    hourly: "precipitation_probability",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
  });
  return "https://api.open-meteo.com/v1/forecast?" + p;
}
export function describeWeather(r, iso, city = "台北") {
  const i = r?.daily?.time?.indexOf(iso);
  if (i == null || i < 0) throw new Error("missing forecast");
  const at = (k) => r.daily[k]?.[i];
  const [min, max, rain, code] = [
    "temperature_2m_min",
    "temperature_2m_max",
    "precipitation_probability_max",
    "weather_code",
  ].map(at);
  if (![min, max, rain, code].every(Number.isFinite)) throw new Error("incomplete forecast");
  const desc =
    code >= 95
      ? "雷雨"
      : code >= 80
        ? "陣雨"
        : code >= 71
          ? "降雪"
          : code >= 51
            ? "有雨"
            : code >= 45
              ? "有霧"
              : code >= 2
                ? "多雲"
                : code === 1
                  ? "晴時多雲"
                  : "晴";
  const now =
    r.current?.time?.startsWith(iso) && Number.isFinite(r.current.temperature_2m)
      ? "，現在 " + Math.round(r.current.temperature_2m) + "°C"
      : "";
  const ranges = [
    [6, 10, "早上"],
    [11, 15, "中午"],
    [16, 20, "傍晚"],
  ];
  const periods = ranges.map(([lo, hi, label]) => {
    const values = [];
    for (let hour = lo; hour <= hi; hour++) {
      const idx = r.hourly?.time?.indexOf(iso + "T" + String(hour).padStart(2, "0") + ":00");
      const x = r.hourly?.precipitation_probability?.[idx];
      if (Number.isFinite(x)) values.push(x);
    }
    return values.length === hi - lo + 1 ? label + Math.max(...values) + "%" : "";
  });
  return {
    min,
    max,
    byTime: periods.every(Boolean) ? "各時段最高降雨機率\n" + periods.join("　") : "",
    rain,
    code,
    summary: cityName(city) + " " + iso.slice(5).replace("-", "/") + "　" + desc + now,
    forecast: Math.round(min) + "–" + Math.round(max) + "°C　最高降雨機率 " + Math.round(rain) + "%",
  };
}
