import { validUid } from "./line-api.mjs";
import { seal, unseal, sign, verify } from "./vault.mjs";
import { cityName } from "./places.mjs";

// Only a keyed identifier is shared with the signed digest lookup.
// The webhook never sends a raw LINE user ID to the weather service.
export const cityKey = (secret, user) => sign(secret, "preferences/v1/" + user);
export function defaultDistrict(env, slot) {
  const name = slot === "owner" ? env.OWNER_DISTRICT : slot === "guest" ? env.GUEST_DISTRICT : "";
  const district = cityName(name?.trim());
  return district.endsWith("區") ? district : "台北";
}
export function loadPref(db, id, district = "台北") {
  const stored = db("SELECT city,paused FROM preferences WHERE id=?", id)[0];
  // Older invitations and pause/resume saved the generic Taipei alias.
  const city = cityName(stored?.city);
  return { city: city === "台北" ? district : city, paused: stored?.paused === 1 };
}
export function setPaused(db, id, paused) {
  db(
    "INSERT INTO preferences VALUES(?, '', ?) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused",
    id,
    paused ? 1 : 0,
  );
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
  if (!/^\d{13}\n(?:[a-zA-Z0-9+/]{43}=|weather|vision)$/.test(msg) || Math.abs(now - Number(time)) > 60000)
    return "";
  const valid = await verify("read/v1/" + msg, auth, secret);
  return valid ? id : "";
}
async function readMorning(origin, secret, id, fetcher, now) {
  if (!secret || new URL(origin).protocol !== "https:" || new URL(origin).origin !== origin)
    throw Error("missing preferences");
  const body = String(now) + "\n" + id;
  const res = await fetcher(origin + "/morning", {
    method: "POST",
    body,
    headers: { "X-Morning-Signature": await sign(secret, "read/v1/" + body) },
    redirect: "manual",
    signal: AbortSignal.timeout(id === "vision" ? 15500 : id === "weather" ? 11000 : 6500),
  });
  if (!res.ok) throw Object.assign(Error("morning lookup failed"), { status: res.status });
  return res.json();
}
export const weatherProbe = (origin, secret, fetcher = fetch) =>
  readMorning(origin, secret, "weather", fetcher, Date.now());
export const visionProbe = (origin, secret, fetcher = fetch) =>
  readMorning(origin, secret, "vision", fetcher, Date.now());

export async function readRemote(origin, secret, uid, fetcher = fetch, now = Date.now()) {
  if (!secret || !uid) throw Error("missing preferences");
  const obj = await readMorning(origin, secret, await cityKey(secret, uid), fetcher, now);
  if (typeof obj.paused !== "boolean" || cityName(obj.city) !== obj.city) throw Error("invalid preferences");
  return {
    city: obj.city,
    paused: obj.paused,
    ...(obj.sent === true ? { sent: true } : {}),
    ...(["owner", "guest"].includes(obj.slot)
      ? { slot: obj.slot, mode: obj.mode, ready: obj.ready === true }
      : {}),
  };
}

// An invite is scoped to one display name and one code. Only its keyed verifier
// is retained on the server. A signed LINE event supplies the eventual user ID.
export const inviteKey = (secret, name, code) =>
  sign(secret, "invite/v1/" + name.trim().normalize("NFC") + "\n" + code);
const validTag = (value) => /^[a-zA-Z0-9+/]{43}=$/.test(value);
const transferKey = (secret) => sign(secret, "delivery/transport/v1");

export async function scheduleRequest(req, secret, now = Date.now(), storageKey) {
  if (!secret || req.method !== "POST" || Number(req.headers.get("content-length")) > 768) return null;
  const auth = req.headers.get("X-Morning-Signature") || "";
  if (!validTag(auth)) return null;
  const msg = await req.text();
  if (msg.length > 768) return null;
  const parts = msg.split("\n");
  const [ts, mode, owner, guest, invitation = "", wrappedOwner = "", wrappedGuest = ""] = parts;
  if (
    ![4, 7].includes(parts.length) ||
    !/^\d{13}$/.test(ts) ||
    Math.abs(now - Number(ts)) > 60000 ||
    !["daily", "holidays", "off"].includes(mode) ||
    !validTag(owner) ||
    guest === owner ||
    (guest && !validTag(guest)) ||
    (invitation && (!validTag(invitation) || guest)) ||
    (wrappedGuest && !guest)
  )
    return null;
  const valid = await verify("schedule/v1/" + msg, auth, secret);
  if (!valid) return null;
  const roster = { owner, guest, mode, time: Number(ts), invitation, sealed: {} };
  for (const [slot, wrapped] of [
    ["owner", wrappedOwner],
    ["guest", wrappedGuest],
  ]) {
    if (!wrapped) continue;
    if (!storageKey) return null;
    try {
      const tag = roster[slot];
      const id = await unseal(await transferKey(secret), ts + "/" + slot + "/" + tag, wrapped);
      if (!validUid(id) || (await cityKey(secret, id)) !== tag) return null;
      roster.sealed[slot] = await seal(storageKey, tag, id);
    } catch {
      return null;
    }
  }
  return roster;
}

export async function configureSchedule(env, fetcher = fetch, now = Date.now()) {
  const secret = env.MORNING_KEY,
    origin = env.MORNING_ORIGIN;
  const uid = env.YOUR_LINE_USER_ID,
    secondary = env.SECOND_LINE_USER_ID;
  if (
    !secret ||
    !validUid(uid) ||
    new URL(origin).protocol !== "https:" ||
    new URL(origin).origin !== origin ||
    (secondary && (!validUid(secondary) || uid === secondary))
  )
    throw Error("missing schedule settings");
  const mode = ["daily", "holidays"].includes(env.PUSH_MODE) ? env.PUSH_MODE : "off";
  const owner = await cityKey(secret, uid),
    guest = secondary ? await cityKey(secret, secondary) : "";
  const code = env.GUEST_INVITE || "";
  const name = env.ROSTER_CHECK?.trim().split(/\r?\n/)[1]?.trim();
  if (code && (guest || !name || !/^\d{6}$/.test(code))) throw Error("invalid invite settings");
  const wrap = async (slot, tag, id) =>
    env.PAIR_AT_SETUP === "on" && id ? seal(await transferKey(secret), now + "/" + slot + "/" + tag, id) : "";
  const body = [
    now,
    mode,
    owner,
    guest,
    code ? await inviteKey(secret, name, code) : "",
    await wrap("owner", owner, uid),
    await wrap("guest", guest, secondary),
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
