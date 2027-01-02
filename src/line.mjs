import { charge, prepareAI } from "./limits.mjs";
import { sign } from "./vault.mjs";
import { lineApi } from "./line-api.mjs";
import { enrol, claimInvite, invitationCode, slotFor } from "./schedule.mjs";
import { cityKey, defaultDistrict, loadPref, savePref, setPaused } from "./preferences.mjs";
import { media } from "./media.mjs";
import { respond } from "./respond.mjs";
import { text } from "./messages.mjs";
import { dateInTaipei } from "./calendar.mjs";
import { onContact } from "./visits.mjs";

export function eligible(e, env) {
  return (
    e?.source?.type === "user" &&
    typeof e.source.userId === "string" &&
    !!e.source.userId &&
    (!env.YOUR_LINE_USER_ID || env.YOUR_LINE_USER_ID === e.source.userId) &&
    ((["message", "follow"].includes(e.type) && !!e.replyToken && e.mode !== "standby") ||
      ["unsend", "unfollow"].includes(e.type))
  );
}
// The database interface uses synchronous single-statement SQLite writes. No network call
// shares a transaction. Only pseudonymous IDs and short-lived state enter storage.
export function tables(db) {
  db(
    "CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY, tag TEXT NOT NULL, due INTEGER, recent TEXT NOT NULL DEFAULT '[]')",
  );
  db(
    "CREATE TABLE IF NOT EXISTS preferences(id TEXT PRIMARY KEY, city TEXT NOT NULL, paused INTEGER NOT NULL)",
  );
  db(
    "CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, data TEXT NOT NULL, until_ms INTEGER NOT NULL)",
  );
  db("CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, until_ms INTEGER NOT NULL)");
  db(
    "CREATE TABLE IF NOT EXISTS meter(id TEXT PRIMARY KEY, amount INTEGER NOT NULL, until_ms INTEGER NOT NULL)",
  );
}
export function prune(db, now) {
  for (const name of ["sessions", "receipts", "meter"]) db("DELETE FROM " + name + " WHERE until_ms<=?", now);
}
export async function handle(e, env, db, fetcher = fetch, now = new Date(), companion) {
  if (!eligible(e, env)) return "ignored";
  if (!env.LINE_CHANNEL_SECRET || !env.LINE_CHANNEL_ACCESS_TOKEN) throw Error("missing LINE configuration");
  const time = now.valueOf();
  const id = await sign(env.LINE_CHANNEL_SECRET, "user:" + e.source.userId);
  if (companion && (!eligible(companion, env) || companion.source.userId !== e.source.userId))
    return "ignored";
  const events = companion ? [e, companion] : [e];
  const keys = await Promise.all(
    events.map((item) =>
      sign(
        env.LINE_CHANNEL_SECRET,
        "event:" + (item.webhookEventId || item.message?.id || item.replyToken || item.timestamp),
      ),
    ),
  );
  prune(db, time);
  const fresh = events.filter(
    (_, i) => db("INSERT OR IGNORE INTO receipts VALUES(?,?) RETURNING id", keys[i], time + 86400000).length,
  );
  if (!fresh.length) return "duplicate";
  let current = fresh.at(-1);
  if (fresh.length === 2) {
    const image = fresh.find((row) => row.message.type === "image").message;
    const caption = fresh.find((row) => row.message.type === "text").message.text;
    current = { ...current, message: { ...image, text: caption } };
  }
  try {
    return await processEvent(current, env, db, fetcher, now, id);
  } catch (error) {
    // A provider failure may be redelivered by LINE. Never convert a reply into a push.
    for (const item of fresh) db("DELETE FROM receipts WHERE id=?", keys[events.indexOf(item)]);
    throw error;
  }
}

async function processEvent(e, env, db, fetcher, now, id) {
  const time = now.valueOf(),
    today = dateInTaipei(now);
  const prefId = await cityKey(env.MORNING_KEY || env.LINE_CHANNEL_SECRET, e.source.userId);
  const guarded = env.CHAT_ROSTER === "on";
  const configured = env.DELIVERY_SEAL && env.MORNING_KEY;
  if (guarded && !configured) return "ignored";
  const code = invitationCode(e);
  let slot = configured ? slotFor(db, prefId) : null;
  let joined = false;
  if (configured && !slot && code && charge(db, "pair:" + id, 1, 6, time + 3600000)) {
    joined = await claimInvite(db, env, e.source.userId, prefId, code, fetcher, time);
    if (joined) {
      slot = slotFor(db, prefId);
      setPaused(db, prefId, false);
    }
  }
  if ((guarded || code) && !slot) return "ignored";
  const ownerVisits = slot?.slot === "owner" && guarded && env.OWNER_VISITS === "on";
  const pauseVisits = ownerVisits ? onContact(db, prefId, time, e) : undefined;
  const district = defaultDistrict(env, slot?.slot);
  const pref = loadPref(db, prefId, district);
  if (slot && e.type !== "unsend" && (e.type === "unfollow" || (!slot.ready && !pref.paused)))
    await enrol(db, env, prefId, e.source.userId, e.type === "unfollow");
  if (e.type === "unfollow") savePref(db, prefId, "", true);
  if (e.type === "unsend" || e.type === "unfollow") {
    db("DELETE FROM sessions WHERE id=?", id);
    return "cleared";
  }
  const row = db("SELECT data,until_ms FROM sessions WHERE id=?", id)[0];
  const state = row ? JSON.parse(row.data) : {};
  // Bound legacy turns by their original session expiry. Their send time is unknown.
  for (const turn of state.turns || []) turn[2] ??= row.until_ms;
  // A failed reply to a new image must not leave the preceding image available for questions.
  if (e.message?.type === "image" && state.photo) {
    delete state.photo;
    if (state.turns) state.turns = state.turns.filter(([, , , source]) => source !== "photo");
    db("UPDATE sessions SET data=? WHERE id=?", JSON.stringify(state), id);
  }
  const io = {
    pauseVisits,
    person: slot?.slot === "owner" && (!ownerVisits || pauseVisits) ? env.OWNER_PERSON?.trim() : undefined,
    city: pref.city,
    district,
    publicOrigin: env.PUBLIC_ORIGIN || env.AUDIO_BASE_URL,
    hasDigest: slot?.mode === "daily" && !pref.paused,
    morningToday: slot?.sent === today,
    setCity: (city) => savePref(db, prefId, city, pref.paused),
    pause: async (value) => {
      setPaused(db, prefId, value);
      if (slot) await enrol(db, env, prefId, e.source.userId, value);
    },
    fetch: fetcher,
    now,
  };
  const owner = slot ? slot.slot === "owner" : env.YOUR_LINE_USER_ID === e.source.userId;
  const cfg = prepareAI(env, io, db, id, owner && ["text", "image", "sticker"].includes(e.message?.type));
  if (slot?.slot === "guest") {
    delete cfg.KNOWN_DATE;
    delete cfg.MY_HOLIDAYS;
  }
  media(cfg, io, state, id);
  let messages;
  try {
    if (code) {
      messages = [
        text(
          joined
            ? "好，每天早上我幫你看" +
                pref.city +
                "的天氣。\n\n傳「更換城市」可以換地方，「暫停早報」就會停。"
            : pref.paused
              ? "早報已暫停。要重新收到就傳「恢復早報」。"
              : "已經配對好了。傳「更換城市」可以換地方，「暫停早報」就會停。",
        ),
      ];
    } else messages = await respond(e, state, cfg, io);
  } catch {
    messages = [text("剛剛斷了一下。再叫我一次？")];
  }
  if (!messages.length) return "ignored";
  if (!Object.keys(state).length) db("DELETE FROM sessions WHERE id=?", id);
  await lineApi(env, fetcher, "message/reply", { replyToken: e.replyToken, messages: messages.slice(0, 5) });
  if (Object.keys(state).length)
    db("INSERT OR REPLACE INTO sessions VALUES(?,?,?)", id, JSON.stringify(state), time + 24 * 3600000);
  return "replied";
}
