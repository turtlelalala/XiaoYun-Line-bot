// A verified webhook, not the deployment action, supplies each actual LINE recipient ID.
// Only the two approved tags can enrol. Delayed or duplicate sends share the same LINE retry key.
import { cityKey, loadPref } from "./preferences.mjs";
import { run } from "./digest.mjs";
import { dateInTaipei } from "./calendar.mjs";

const enc = (s) => new TextEncoder().encode(s);
const decode = (s) => Uint8Array.from(atob(s), (v) => v.charCodeAt(0));
const toBase64 = (data) => btoa(String.fromCharCode(...new Uint8Array(data)));
const keyOf = (key, op) => crypto.subtle.importKey("raw", decode(key), "AES-GCM", false, [op]);
export function scheduleTable(db) {
  db(
    "CREATE TABLE IF NOT EXISTS delivery(slot TEXT PRIMARY KEY, tag TEXT NOT NULL, sealed TEXT, sent TEXT, mode TEXT NOT NULL, updated INTEGER NOT NULL)",
  );
}
export function register(db, { owner, guest, mode, time }) {
  const changed = db("SELECT updated FROM delivery WHERE slot='owner'")[0];
  if (changed && changed.updated >= time) return;
  for (const [slot, tag] of [
    ["owner", owner],
    ["guest", guest],
  ]) {
    if (!tag || (slot === "guest" && tag === owner)) {
      db("DELETE FROM delivery WHERE slot=?", slot);
      continue;
    }
    db(
      "INSERT INTO delivery(slot,tag,mode,updated) VALUES(?,?,?,?) ON CONFLICT(slot) DO UPDATE SET sealed=CASE WHEN tag=excluded.tag THEN sealed ELSE NULL END,sent=CASE WHEN tag=excluded.tag THEN sent ELSE NULL END,tag=excluded.tag,mode=excluded.mode,updated=excluded.updated",
      slot,
      tag,
      mode,
      time,
    );
  }
}
export async function enrol(db, env, tag, uid, remove) {
  const row = db("SELECT slot,sealed FROM delivery WHERE tag=?", tag)[0];
  if (!row) return;
  if (remove) {
    db("UPDATE delivery SET sealed=NULL WHERE tag=?", tag);
    return;
  }
  if (row.sealed || !env.DELIVERY_SEAL || !/^U[a-f0-9]{32}$/i.test(uid)) return;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc(tag) },
    await keyOf(env.DELIVERY_SEAL, "encrypt"),
    enc(uid),
  );
  db("UPDATE delivery SET sealed=? WHERE tag=?", toBase64(iv) + "." + toBase64(data), tag);
}
export async function deliverMorning(db, env, io = { fetch }, now = new Date()) {
  const date = dateInTaipei(now);
  for (const row of db("SELECT * FROM delivery WHERE sealed IS NOT NULL ORDER BY slot DESC")) {
    if (row.sent === date || row.mode === "off" || (row.slot === "guest" && row.mode !== "daily")) continue;
    const pref = loadPref(db, row.tag);
    if (pref.paused) continue;
    const [iv, data] = row.sealed.split(".");
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv), additionalData: enc(row.tag) },
      await keyOf(env.DELIVERY_SEAL, "decrypt"),
      decode(data),
    );
    const uid = new TextDecoder().decode(decrypted);
    if ((await cityKey(env.MORNING_KEY, uid)) !== row.tag) throw Error("recipient mismatch");
    const result = await run(
      {
        LINE_CHANNEL_ACCESS_TOKEN: env.LINE_CHANNEL_ACCESS_TOKEN,
        YOUR_LINE_USER_ID: uid,
        KNOWN_DATE: env.KNOWN_DATE,
        CAT_BIRTHDAY: env.CAT_BIRTHDAY,
        PUSH_MODE: row.mode,
        ACTION: "scheduled",
        CITY: pref.city,
        WEATHER_ONLY: row.slot === "guest",
      },
      io,
      now,
    );
    if (result === "accepted" || result === "duplicate")
      db("UPDATE delivery SET sent=? WHERE slot=? AND tag=?", date, row.slot, row.tag);
  }
}
