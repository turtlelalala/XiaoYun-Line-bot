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
  return { city: obj.city, paused: obj.paused };
}
