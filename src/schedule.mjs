import { seal, unseal } from "./vault.mjs";
import { cityKey, defaultDistrict, inviteKey, loadPref } from "./preferences.mjs";
import { morningBatch } from "./delivery.mjs";
import { validUid, profile } from "./line-api.mjs";
import { dateInTaipei } from "./calendar.mjs";

export function scheduleTable(db) {
  db(
    "CREATE TABLE IF NOT EXISTS delivery(slot TEXT PRIMARY KEY, tag TEXT NOT NULL, sealed TEXT, sent TEXT, mode TEXT NOT NULL, updated INTEGER NOT NULL)",
  );
  db(
    "CREATE TABLE IF NOT EXISTS invitations(slot TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL)",
  );
}
export function register(db, { owner, guest, invitation, mode, time, sealed = {} }) {
  const current = db("SELECT updated,tag FROM delivery WHERE slot='owner'")[0];
  if (current && current.updated >= time) return;
  const previous = db("SELECT * FROM invitations WHERE slot='guest'")[0];
  if (invitation) {
    if (previous?.verifier === invitation && current?.tag === owner) {
      // Re-checking the webhook must not drop a paired guest or reopen a used invitation.
      guest = db("SELECT tag FROM delivery WHERE slot='guest'")[0]?.tag;
    } else {
      db("INSERT OR REPLACE INTO invitations VALUES('guest',?,?)", invitation, time + 30 * 86400000);
      guest = "";
    }
  } else db("DELETE FROM invitations WHERE slot='guest'");
  for (const [slot, tag] of [
    ["owner", owner],
    ["guest", guest],
  ]) {
    if (!tag || (slot === "guest" && tag === owner)) {
      db("DELETE FROM delivery WHERE slot=?", slot);
      continue;
    }
    const locked = loadPref(db, tag).paused ? null : sealed[slot] || null;
    db(
      "INSERT INTO delivery(slot,tag,mode,updated,sealed) VALUES(?,?,?,?,?) ON CONFLICT(slot) DO UPDATE SET sealed=CASE WHEN tag=excluded.tag THEN COALESCE(excluded.sealed,sealed) ELSE excluded.sealed END,sent=CASE WHEN tag=excluded.tag THEN sent ELSE NULL END,tag=excluded.tag,mode=excluded.mode,updated=excluded.updated",
      slot,
      tag,
      mode,
      time,
      locked,
    );
  }
}
export function invitationCode(event) {
  if (event.type !== "message" || event.message?.type !== "text") return "";
  const text = String(event.message.text || "").normalize("NFKC");
  return (
    text.match(
      /^[「『" ]*(?:小[雲昀]\s*)?(?:開啟|訂閱)?(?:天氣)?早報[\s+:：-]*(\d{6})[ 」』"。!！]*$/u,
    )?.[1] || ""
  );
}
export function slotFor(db, tag) {
  return db("SELECT slot,mode,sent,sealed IS NOT NULL AS ready FROM delivery WHERE tag=?", tag)[0];
}
export async function claimInvite(db, env, uid, tag, code, fetcher, time) {
  if (!env.DELIVERY_SEAL || !env.MORNING_KEY || !code || !validUid(uid)) return false;
  const invitation = db("SELECT * FROM invitations WHERE slot='guest' AND expires>?", time)[0];
  const owner = db("SELECT * FROM delivery WHERE slot='owner'")[0];
  if (
    !invitation ||
    owner?.mode !== "daily" ||
    tag === owner.tag ||
    db("SELECT 1 FROM delivery WHERE slot='guest'").length
  )
    return false;
  const name = await profile(env, fetcher, uid);
  if (!name) return false;
  const verifier = await inviteKey(env.MORNING_KEY, name, code);
  if (verifier !== invitation.verifier) return false;
  const sealed = await seal(env.DELIVERY_SEAL, tag, uid);
  // The insert and both guards share one atomic SQL statement. Recheck after the profile lookup.
  return (
    db(
      "INSERT OR IGNORE INTO delivery(slot,tag,mode,updated,sealed) SELECT 'guest',?,mode,updated,? FROM delivery WHERE slot='owner' AND updated=? AND mode='daily' AND tag<>? AND EXISTS(SELECT 1 FROM invitations WHERE slot='guest' AND verifier=? AND expires>?) RETURNING slot",
      tag,
      sealed,
      owner.updated,
      tag,
      verifier,
      time,
    ).length === 1
  );
}
export async function enrol(db, env, tag, uid, remove) {
  const row = db("SELECT slot,sealed FROM delivery WHERE tag=?", tag)[0];
  if (!row) return;
  if (remove) {
    db("UPDATE delivery SET sealed=NULL WHERE tag=?", tag);
    return;
  }
  if (row.sealed || !env.DELIVERY_SEAL || !validUid(uid)) return;
  const sealed = await seal(env.DELIVERY_SEAL, tag, uid);
  db("UPDATE delivery SET sealed=? WHERE tag=?", sealed, tag);
}
export async function deliverMorning(db, env, io = { fetch }, now = new Date()) {
  const date = dateInTaipei(now);
  const send = morningBatch(env, io, now);
  let failed = false;
  for (const row of db("SELECT * FROM delivery WHERE sealed IS NOT NULL ORDER BY slot DESC")) {
    try {
      if (row.sent === date || row.mode === "off" || (row.slot === "guest" && row.mode !== "daily")) continue;
      const district = defaultDistrict(env, row.slot);
      const pref = loadPref(db, row.tag, district);
      if (pref.paused) continue;
      const uid = await unseal(env.DELIVERY_SEAL, row.tag, row.sealed);
      if ((await cityKey(env.MORNING_KEY, uid)) !== row.tag) throw Error("recipient mismatch");
      const result = await send({ ...row, uid, city: pref.city }, () => {
        const check = slotFor(db, row.tag);
        const current = loadPref(db, row.tag, district);
        return (
          check?.ready &&
          check.slot === row.slot &&
          check.sent !== date &&
          check.mode === row.mode &&
          !current.paused &&
          current.city === pref.city
        );
      });
      if (result === "accepted" || result === "duplicate")
        db("UPDATE delivery SET sent=? WHERE slot=? AND tag=?", date, row.slot, row.tag);
    } catch {
      // A failed request for one recipient must not suppress another person's update.
      failed = true;
    }
  }
  if (failed) throw Error("morning delivery incomplete");
}
