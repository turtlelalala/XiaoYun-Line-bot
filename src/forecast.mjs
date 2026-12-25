import { dateInTaipei, shift, TAIPEI } from "./calendar.mjs";
import { places, cityName } from "./places.mjs";

const CWA = "https://www.cwa.gov.tw/V8/C/W/Town/";
export const townUrl = (id) => CWA + "Town.html?TID=" + id;
export const hourText = (hour) => String(hour).padStart(2, "0");
const probability = (v) => Number.isFinite(v) && v >= 0 && v <= 100;
const temperature = (v) => Number.isFinite(v) && v >= -60 && v <= 60;
const degrees = (lo, hi) =>
  [Math.round(lo), Math.round(hi)].filter((x, i, a) => i === 0 || x !== a[0]).join("–") + "°C";
const label = (city) => (city === "台北" ? "台北・信義區" : city.endsWith("區") ? "台北・" + city : city);

const peakPeriod = (periods) => periods.reduce((a, b) => (b.rain > a.rain ? b : a));
function periodCondition(periods, peak = peakPeriod(periods)) {
  const severe = periods.find((p) => /雷雨|雷陣雨|雪/.test(p.condition));
  return (severe || peak).condition;
}

// CWA publishes a rolling table. The first time cell can be a partial
// three-hour interval. Later dates switch from hourly to three-hour columns.
export function townForecast(html, iso, city, from = 6, until = 24) {
  const dates = [...html.matchAll(/<th id="PC3_(D\d+)"[^>]*>\s*(\d{1,2})\/(\d{1,2})/g)];
  const key = dates.find(([, , m, d]) => iso.endsWith("-" + hourText(m) + "-" + hourText(d)))?.[1];
  if (!key) throw Error("missing CWA day");
  const rows = { T: new Map(), Po: new Map(), Wx: new Map() };
  // Around midnight the date-group header may refer to the next day.
  // Only the qualified hour (D2H21 etc.) identifies the actual period.
  const cells = /<td\b[^>]*\bheaders="PC3_(Po|T|Wx) [^"]*?PC3_(D\d+)H(\d\d)[^"]*"[^>]*>([\s\S]*?)<\/td>/g;
  for (const [, type, day, h, cell] of html.matchAll(cells)) {
    if (day !== key || +h >= until || +h >= 24) continue;
    const v =
      type === "T"
        ? Number(cell.match(/class="tem-C[^"]*">\s*(-?\d+)\s*</)?.[1])
        : type === "Po"
          ? Number(cell.trim().match(/^(\d{1,3})%$/)?.[1])
          : cell.match(/title="([\p{Script=Han}、或]{1,28})"/u)?.[1];
    rows[type].set(+h, v);
  }
  const periods = [],
    temperatures = [];
  for (const [h, t] of rows.T) if (h >= from && temperature(t)) temperatures.push(t);
  for (const [h, p] of rows.Po) {
    const end = Math.min(h + 3 - (h % 3), until);
    if (end <= from) continue;
    const start = Math.max(from, h);
    if (
      start !== (periods.at(-1)?.end ?? from) ||
      !probability(p) ||
      !rows.Wx.get(h) ||
      !temperature(rows.T.get(h))
    )
      throw Error("incomplete CWA interval");
    periods.push({ start, end, rain: p, condition: rows.Wx.get(h) });
    if (h < from && !rows.T.has(from)) temperatures.push(rows.T.get(h));
  }
  if (periods.at(-1)?.end !== until || !temperatures.length) throw Error("incomplete CWA day");
  const min = Math.min(...temperatures),
    max = Math.max(...temperatures);
  const strongest = peakPeriod(periods);
  const condition = periodCondition(periods, strongest);
  return {
    place: label(city),
    source: "中央氣象署",
    url: townUrl(places[city][2]),
    min,
    max,
    degrees: degrees(min, max),
    condition,
    periods,
    rain: strongest.rain,
  };
}
// https://open-meteo.com/en/docs#weathervariables
const conditions = new Map(
  [
    ["晴", [0]],
    ["晴時多雲", [1]],
    ["多雲", [2]],
    ["陰天", [3]],
    ["有霧", [45, 48]],
    ["毛毛雨", [51, 53, 55]],
    ["凍雨", [56, 57, 66, 67]],
    ["有雨", [61, 63, 65]],
    ["降雪", [71, 73, 75, 77, 85, 86]],
    ["陣雨", [80, 81, 82]],
    ["雷雨", [95, 96, 97, 99]],
  ].flatMap(([label, codes]) => codes.map((code) => [code, label])),
);
export function weatherUrl(city = "台北") {
  const [lat, lon] = places[cityName(city)];
  const p = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    timezone: TAIPEI,
    // Midnight of day three is the end of tomorrow's last hour.
    forecast_days: "3",
    hourly: "precipitation_probability,temperature_2m,weather_code",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
  });
  return "https://api.open-meteo.com/v1/forecast?" + p;
}
export function describeWeather(r, iso, city = "台北", from = 6, until = 24) {
  const i = r?.daily?.time?.indexOf(iso);
  if (i == null || i < 0) throw Error("missing forecast");
  const at = (k) => r.daily[k]?.[i];
  let min = at("temperature_2m_min"),
    max = at("temperature_2m_max");
  const rain = at("precipitation_probability_max"),
    condition = conditions.get(at("weather_code"));
  if (!temperature(min) || !temperature(max) || min > max || !probability(rain) || !condition)
    throw Error("invalid forecast");
  const hourly = r.hourly || {};
  const indexes = new Map(hourly.time?.map((v, i) => [v, i]));
  const periods = [],
    temps = [];
  const stamp = (h) => (h === 24 ? shift(iso, 1) + "T00:00" : iso + "T" + hourText(h) + ":00");
  for (let h = from; h < until; h++) {
    // Open-Meteo labels precipitation probability at the END of each hour.
    const endIndex = indexes.get(stamp(h + 1));
    const p = hourly.precipitation_probability?.[endIndex];
    const t = hourly.temperature_2m?.[indexes.get(stamp(h))];
    if (probability(p))
      periods.push({
        start: h,
        end: h + 1,
        rain: Math.round(p),
        condition: conditions.get(hourly.weather_code?.[endIndex]),
      });
    if (temperature(t)) temps.push(t);
  }
  if (temps.length === until - from) {
    min = Math.min(...temps);
    max = Math.max(...temps);
  }
  if (periods.length !== until - from) periods.length = 0;
  return {
    place: label(city),
    source: "Open-Meteo",
    url: "https://open-meteo.com/",
    min,
    max,
    degrees: degrees(min, max),
    condition: periods.length ? periodCondition(periods) || condition : condition,
    periods,
    rain,
  };
}

export async function forecast(iso, io, city = "台北", { start = 6, end: until = 24, clock = false } = {}) {
  const now = io.now || new Date();
  const current = iso === dateInTaipei(now) ? (now.getUTCHours() + 8) % 24 : 0;
  const from = Math.max(start, current);
  if (from >= until) throw Error("period passed");
  const [, , id] = places[city];
  // Workers rejects a global fetch called with the injected I/O object as its receiver.
  const fetcher = io.fetch;
  async function get(url, ms) {
    const res = await fetcher(url, {
      signal: AbortSignal.timeout(ms),
      cf: { cacheEverything: true, cacheTtl: 900 },
    });
    if (!res.ok) throw Error("weather unavailable");
    return res;
  }
  if (id) {
    try {
      const r = await get(CWA + "MOD/3hr/" + id + "_3hr_PC.html", 3200);
      const updated = Date.parse(r.headers?.get?.("last-modified"));
      if (Number.isFinite(updated) && now - updated > 6 * 3600000) throw Error("stale CWA");
      // A question about 19:30 must still show CWA's 18:00–21:00 probability.
      const lo = clock ? Math.max(current, Math.floor(start / 3) * 3) : from;
      const hi = clock ? Math.ceil(until / 3) * 3 : until;
      return townForecast(await r.text(), iso, city, lo, hi);
    } catch {
      /* A missing or changed table is safer replaced as a whole. */
    }
  }
  return describeWeather(await (await get(weatherUrl(city), 4800)).json(), iso, city, from, until);
}
