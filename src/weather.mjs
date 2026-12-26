import { shift } from "./calendar.mjs";
import { cityName, weatherRequest } from "./places.mjs";
import { forecast } from "./forecast.mjs";
import { brief, missingWeather } from "./brief.mjs";
import { text } from "./messages.mjs";

// Accept LINE text and speech such as 下午四點, 明晚七點半 or 19:30.
const clock =
  /(?<![\d一二兩三四五六七八九十])(凌晨|上午|早上|中午|下午|傍晚|晚上|今早|今晚|明早|明晚)?([01]?\d|2[0-3]|二十[一二三]?|十[一二三四五六七八九]?|[零一二兩三四五六七八九])(?:[點点](半)?|:([0-5]\d))/g;
function clockRange(t) {
  const matches = [...t.matchAll(clock)];
  if (!matches.length || matches.length > 2) return null;
  const hour = ([, part = matches[0][1], num]) => {
    const digit = (d) => "零一二三四五六七八九".indexOf(d || "零");
    const [tens, units] = num.split("十");
    let h = /^\d+$/.test(num)
      ? Number(num)
      : num === "兩"
        ? 2
        : units === undefined
          ? digit(num)
          : (digit(tens) || 1) * 10 + digit(units);
    if (h === 12 && part === "凌晨") h = 0;
    if (h === 12 && /晚上|今晚|明晚/.test(part)) return 24;
    if (h < 12 && /中午|下午|傍晚|晚上|今晚|明晚/.test(part)) h += 12;
    return h;
  };
  const start = hour(matches[0]),
    second = matches[1];
  const end = second ? hour(second) + Number(!!second[3] || Number(second[4]) > 0) : start + 1;
  if (start === 24) return [24, 25];
  return end > start && end <= 24 ? [start, end] : null;
}
function timeOfDay(t) {
  if (/凌晨/.test(t)) return [0, 6];
  if (/早上|明早|上午|今早/.test(t)) return [6, 12];
  if (/中午/.test(t)) return [11, 14];
  if (/下午/.test(t)) return [12, 18];
  if (/傍晚|下班/.test(t)) return [16, 20];
  if (/晚上|今晚|明晚/.test(t)) return [18, 24];
  return [0, 24];
}
async function weatherCard(date, io, city, t, now, hours) {
  let [start, end] = hours || timeOfDay(t);
  if (date !== now && start === 0 && end === 24) start = 6;
  if (date === now && ((io.now || new Date()).getUTCHours() + 8) % 24 >= end)
    return text("今天這段時間已經過了。要看明天同一時段，可以加上「明天」。");
  try {
    const w = await forecast(date, io, city, { start, end, clock: !!hours });
    const clothes = !/外套|冷|熱|穿什麼/.test(t)
      ? ""
      : w.min <= 15
        ? "偏冷，穿件厚外套。"
        : w.min <= 21
          ? "帶件薄外套。"
          : "短袖就可以。";
    return brief({ date, w, clothes, origin: io.publicOrigin });
  } catch {
    return missingWeather(city);
  }
}
export async function weatherReply(msg, t, state, io, iso, n, prior, fromMorning) {
  const follow = t.normalize("NFKC").replace(/[?!,、。\s]/g, "");
  const recent = prior?.until > n;
  const request = weatherRequest(msg, t, io);
  if (request?.direct) return [request.direct];
  const hours = clockRange(follow);
  const shortTime =
    hours &&
    /^(?:那|所以)?(?:明天|今天)?(?:至|到|[-~])?(?:呢|咧|勒|如何|嗎)?$/.test(follow.replace(clock, ""));
  const followup =
    (recent || fromMorning) &&
    (shortTime ||
      /^(?:那|所以|那麼)?(?:今天|明天|明早|早上|中午|下午|傍晚|晚上|下班|今早|今晚|明晚|雨|還會|會不會|下到幾點)(?:呢|咧|勒|如何|會冷嗎|會熱嗎|會濕嗎|會不會冷|會不會熱|嗎|幾點停|還會嗎)?$/.test(
        follow,
      ));
  const asksClothing =
    follow.length <= 24 &&
    /^(?:那|所以)?(?:今天|明天|今晚|早上|明早)?(?:有|還|會|要|不|需要|帶|穿|多|很|需|用)*(?:外套|冷|熱|穿什麼|帶傘)(?:嗎|呢|咧|啊)?$/.test(
      follow,
    );
  if (!request && !followup && !asksClothing) return null;
  const same = recent && !request?.explicit;
  const city = cityName(same ? prior.city : request?.city || io.city);
  const tomorrow =
    /明天|明早|明晚|明日/.test(follow) ||
    (same && !/今天|今日|今晚|現在|今早/.test(follow) && prior.date === shift(iso, 1));
  const midnight = hours?.[0] === 24;
  if (midnight && tomorrow) return [text("明晚十二點已經是後天了。我這裡只有今天和明天的預報。")];
  const date = tomorrow || midnight ? shift(iso, 1) : iso;
  state.forecast = { date, city, until: n + 15 * 60 * 1000 };
  return [await weatherCard(date, io, city, follow, iso, midnight ? [0, 1] : hours)];
}
