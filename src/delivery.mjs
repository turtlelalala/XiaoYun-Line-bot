import { dateInTaipei } from "./calendar.mjs";
import { digest, occasion } from "./digest.mjs";
import { lineApi, validUid, pushAllowance } from "./line-api.mjs";

export async function retryKey(date) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode("xiaoyun-digest-v2-" + date)),
  );
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes.slice(0, 16), (v) => v.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

// Callers submit recipients serially. Keep one account check per batch so a
// delayed LINE quota counter cannot spend the last slot on two people.
export function morningBatch(env, io = { fetch }, now = new Date()) {
  const date = dateInTaipei(now);
  const hour = (now.getUTCHours() + 8) % 24;
  // One short-lived snapshot per city. If the primary weather service is
  // unavailable, defer to the next scheduled attempt until the last window.
  const weather = {
    now,
    fetch: io.fetch,
    forecasts: new Map(),
    deferMissing: hour === 8 && now.getUTCMinutes() < 37,
  };
  let remaining;
  return async ({ uid, slot, mode, city }, canSend) => {
    if (!["owner", "guest"].includes(slot) || !["daily", "holidays"].includes(mode)) return "off";
    if (hour < 8 || hour >= 12) return "outside-window";
    if (mode === "holidays" && (slot !== "owner" || !occasion(date, env).length)) return "normal-day";
    if (!validUid(uid)) throw Error("invalid recipient");
    remaining ??= await pushAllowance(env, io.fetch);
    if (remaining <= 0) return "quota-guard";
    const guest = slot === "guest";
    const messages = await digest(
      date,
      {
        CITY: city,
        WEATHER_ONLY: guest,
        PUBLIC_ORIGIN: env.PUBLIC_ORIGIN || env.MORNING_ORIGIN || env.AUDIO_BASE_URL,
        ...(guest ? {} : { CAT_BIRTHDAY: env.CAT_BIRTHDAY, KNOWN_DATE: env.KNOWN_DATE }),
      },
      weather,
    );
    if (!messages.length) return "weather-unavailable";
    const key = await retryKey(date + (guest ? "-weather" : ""));
    if (!(await canSend())) return "cancelled";
    remaining--;
    const result = await lineApi(env, io.fetch, "message/push", { to: uid, messages }, key);
    if (result?.duplicate) return "duplicate";
    if (result?.sentMessages?.length !== messages.length || result.sentMessages.some((m) => !m.id))
      throw Error("missing LINE receipt");
    return "accepted";
  };
}
