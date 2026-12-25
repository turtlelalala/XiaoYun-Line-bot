import { day, birthday, shift } from "./calendar.mjs";
import { cityName } from "./places.mjs";
import { forecast } from "./forecast.mjs";
import { brief, calendarOnly } from "./brief.mjs";

function knownDays(date, start) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(start || "") ||
    start > date ||
    !Number.isFinite(Date.parse(start)) ||
    shift(start, 0) !== start
  )
    return 0;
  return (Date.parse(date) - Date.parse(start)) / 86400000 + 1;
}
export function occasion(date, env = {}) {
  const d = day(date);
  return [
    d.holiday,
    ...d.start.map((name) => "台大" + name),
    birthday(date, env.CAT_BIRTHDAY).isBirthday ? "小雲生日" : "",
    knownDays(date, env.KNOWN_DATE) && date.slice(5) === env.KNOWN_DATE.slice(5) ? "相遇紀念日" : "",
  ].filter(Boolean);
}

export async function digest(date, env = {}, io = { fetch }) {
  const owner = !env.WEATHER_ONLY,
    city = cityName(env.CITY);
  const names = owner ? occasion(date, env) : [];
  if (owner) {
    const next = day(shift(date, 1)).start.find((s) => s.includes("考週"));
    if (next) names.push("明天起是台大" + next);
  }
  const notice = names.join("、");
  const days = owner && knownDays(date, env.KNOWN_DATE);
  let w;
  try {
    w = io.forecasts?.get(city) ?? (await forecast(date, io, city));
    io.forecasts?.set(city, w);
  } catch {
    if (io.deferMissing || !owner) return [];
    return [calendarOnly(date, days, env.PUBLIC_ORIGIN, notice, city)];
  }
  return [brief({ date, w, notice, calendar: owner, origin: env.PUBLIC_ORIGIN, days })];
}
