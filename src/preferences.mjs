import { cityName } from "./places.mjs";

// Only a keyed identifier is shared with the signed digest lookup.
// The webhook never sends a raw LINE user ID to the weather service.
const enc = (s) => new TextEncoder().encode(s);
async function key(secret, op) {
  return crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, [op]);
}
async function sign(secret, value) {
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret, "sign"), enc(value)));
  return btoa(String.fromCharCode(...bytes));
}
export const cityKey = (secret, user) => sign(secret, "preferences/v1/" + user);
export function loadPref(db, id) {
  const stored = db("SELECT city,paused FROM preferences WHERE id=?", id)[0];
  return { city: cityName(stored?.city), paused: stored?.paused === 1 };
}
export function savePref(db, id, city, paused) {
  if (!city && !paused) {
    db("DELETE FROM preferences WHERE id=?", id);
    return;
  }
  db("INSERT OR REPLACE INTO preferences VALUES(?,?,?)", id, city ? cityName(city) : "", paused ? 1 : 0);
}
export async function readRequest(req, secret, now = Date.now()) {
  if (!secret || req.method !== "POST" || Number(req.headers.get("content-length")) > 256) return "";
  const auth = req.headers.get("X-Morning-Signature");
  if (!/^[a-zA-Z0-9+/]{43}=$/.test(auth || "")) return "";
  const msg = await req.text();
  const [time, id] = msg.split("\n");
  if (!/^\d{13}\n[a-zA-Z0-9+/]{43}=$/.test(msg) || Math.abs(now - Number(time)) > 60000) return "";
  const valid = await crypto.subtle.verify(
    "HMAC",
    await key(secret, "verify"),
    Uint8Array.from(atob(auth), (v) => v.charCodeAt(0)),
    enc("read/v1/" + msg),
  );
  return valid ? id : "";
}
export async function readRemote(origin, secret, uid, fetcher = fetch, now = Date.now()) {
  if (!secret || !uid || new URL(origin).protocol !== "https:" || new URL(origin).origin !== origin)
    throw Error("missing preferences");
  const body = String(now) + "\n" + (await cityKey(secret, uid));
  const res = await fetcher(origin + "/morning", {
    method: "POST",
    body,
    headers: { "X-Morning-Signature": await sign(secret, "read/v1/" + body) },
    redirect: "manual",
    signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) throw Error("no preferences");
  const obj = await res.json();
  if (typeof obj.paused !== "boolean" || cityName(obj.city) !== obj.city) throw Error("invalid preferences");
  return { city: obj.city, paused: obj.paused, ...(obj.sent === true ? { sent: true } : {}) };
}

// The signed schedule manifest contains no plaintext user IDs, key material or dates of significance.
export async function scheduleRequest(req, secret, now = Date.now()) {
  if (!secret || req.method !== "POST" || Number(req.headers.get("content-length")) > 256) return null;
  const auth = req.headers.get("X-Morning-Signature") || "";
  if (!/^[a-zA-Z0-9+/]{43}=$/.test(auth)) return null;
  const msg = await req.text();
  if (!/^\d{13}\n(?:daily|holidays|off)\n[a-zA-Z0-9+/]{43}=\n(?:[a-zA-Z0-9+/]{43}=)?$/.test(msg)) return null;
  const [ts, mode, owner, guest] = msg.split("\n");
  if (Math.abs(now - Number(ts)) > 60000) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await key(secret, "verify"),
    Uint8Array.from(atob(auth), (c) => c.charCodeAt(0)),
    enc("schedule/v1/" + msg),
  );
  return valid ? { owner, guest, mode, time: Number(ts) } : null;
}
export async function configureSchedule(env, fetcher = fetch, now = Date.now()) {
  const secret = env.MORNING_KEY,
    origin = env.MORNING_ORIGIN;
  if (
    !secret ||
    !env.YOUR_LINE_USER_ID ||
    new URL(origin).protocol !== "https:" ||
    new URL(origin).origin !== origin
  )
    throw Error("missing schedule settings");
  const mode = ["daily", "holidays"].includes(env.PUSH_MODE) ? env.PUSH_MODE : "off";
  const body = [
    now,
    mode,
    await cityKey(secret, env.YOUR_LINE_USER_ID),
    env.SECOND_LINE_USER_ID ? await cityKey(secret, env.SECOND_LINE_USER_ID) : "",
  ].join("\n");
  const res = await fetcher(origin + "/schedule", {
    method: "POST",
    body,
    headers: { "X-Morning-Signature": await sign(secret, "schedule/v1/" + body) },
    redirect: "manual",
    signal: AbortSignal.timeout(6500),
  });
  if (res.status !== 204) throw Error("schedule settings rejected");
}
