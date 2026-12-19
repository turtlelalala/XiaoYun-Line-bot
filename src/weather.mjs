import { shift } from "./calendar.mjs";
import { cityName, weatherRequest } from "./places.mjs";
import { forecast } from "./forecast.mjs";
import { brief, missingWeather } from "./brief.mjs";
import { text } from "./messages.mjs";

function timeOfDay(t) {
  if (/凌晨/.test(t)) return [0, 6];
  if (/早上|明早|上午|今早/.test(t)) return [6, 12];
  if (/中午/.test(t)) return [11, 14];
  if (/下午/.test(t)) return [12, 18];
  if (/傍晚|下班/.test(t)) return [16, 20];
  if (/晚上|今晚|明晚/.test(t)) return [18, 24];
  return [0, 24];
}
async function weatherCard(date, io, city, t, now) {
  let [start, end] = timeOfDay(t);
  if (date !== now && start === 0 && end === 24) start = 6;
  if (date === now && ((io.now || new Date()).getUTCHours() + 8) % 24 >= end)
    return text("今天這段時間已經過了。要看明天同一時段，可以加上「明天」。");
  try {
    const w = await forecast(date, io, city, start, end);
    const clothes = !/外套|冷|熱|穿什麼/.test(t)
      ? ""
      : w.min <= 15
        ? "偏冷，穿件厚外套。"
        : w.min <= 21
          ? "帶件薄外套。"
          : "短袖就可以。";
    return brief({ date, w, clothes });
  } catch {
    return missingWeather(city);
  }
}
export async function weatherReply(msg, t, state, io, iso, n, prior, fromMorning) {
  const follow = t.replace(/[？?！!，。\s]/g, "");
  const recent = prior?.until > n;
  const request = weatherRequest(msg, t, io);
  if (request?.direct) return [request.direct];
  const followup =
    (recent || fromMorning) &&
    /^(?:那|所以|那麼)?(?:今天|明天|明早|早上|中午|下午|傍晚|晚上|下班|今早|今晚|明晚|雨|還會|會不會|下到幾點)(?:呢|咧|勒|如何|會冷嗎|會熱嗎|會濕嗎|會不會冷|會不會熱|嗎|幾點停|還會嗎)?$/.test(
      follow,
    );
  const clothes =
    follow.length <= 24 &&
    /^(?:那|所以)?(?:今天|明天|今晚|早上|明早)?(?:有|還|會|要|不|需要|帶|穿|多|很|需|用)*(?:外套|冷|熱|穿什麼|帶傘)(?:嗎|呢|咧|啊)?$/.test(
      follow,
    );
  if (!request && !followup && !clothes) return null;
  const same = recent && !request?.explicit;
  const city = cityName(same ? prior.city : request?.city || io.city);
  const tomorrow =
    /明天|明早|明晚|明日/.test(follow) ||
    (same && !/今天|今日|今晚|現在|今早/.test(follow) && prior.date === shift(iso, 1));
  const date = tomorrow ? shift(iso, 1) : iso;
  state.forecast = { date, city, until: n + 15 * 60 * 1000 };
  return [await weatherCard(date, io, city, follow, iso)];
}
