import { dateInTaipei } from "./calendar.mjs";

export function charge(db, key, amount, cap, until) {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > cap || !Number.isSafeInteger(cap)) return false;
  return (
    db(
      "INSERT INTO meter VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET amount=amount+excluded.amount WHERE amount+excluded.amount<=? RETURNING amount",
      key,
      amount,
      until,
      cap,
    ).length === 1
  );
}

const day = 86400000;
const freeBackoff = 10 * 60000;

// Wrap only actual inference. Reading a menu or checking the weather costs no chat turn.
export function prepareAI(env, io, db, id, ownerChat) {
  const { OPENAI_API_KEY, ...cfg } = env;
  const time = io.now.valueOf();
  const today = dateInTaipei(io.now);
  // The provider can reject requests across a UTC reset. Recheck on demand,
  // without carrying forward a legacy all-day outage or changing usage counts.
  if (db("SELECT 1 FROM meter WHERE id='free-retry' AND until_ms>?", time).length) {
    io.limit = "daily";
    cfg.FREE_AI = "off";
  } else if (env.AI && env.FREE_AI === "on") {
    let counted = false;
    cfg.AI = {
      async run(...args) {
        if (io.limit) return null;
        if (!counted && !charge(db, "daily:" + today + ":" + id, 1, 180, time + 2 * day)) {
          io.limit = "chat";
          return null;
        }
        counted = true;
        try {
          return await env.AI.run(...args);
        } catch (err) {
          // A generic 429 can be transient. Only cache an explicit daily exhaustion.
          if (/daily free allocation|\b(?:4006|3036)\b/i.test(String(err?.code || "") + " " + String(err))) {
            io.limit = "daily";
            const reset = (Math.floor(time / day) + 1) * day;
            db("INSERT OR REPLACE INTO meter VALUES('free-retry',1,?)", Math.min(reset, time + freeBackoff));
          }
          return null;
        }
      },
    };
  }
  const until = Date.parse(env.OPENAI_GRANT_UNTIL);
  if (
    ownerChat &&
    OPENAI_API_KEY &&
    env.OPENAI_MODE === "sol-low" &&
    /T.*(?:Z|[+-]\d\d:\d\d)$/.test(env.OPENAI_GRANT_UNTIL) &&
    until > time
  ) {
    const windows = [
      ["backup:" + today, 24, time + 2 * day],
      ["grant:" + env.OPENAI_GRANT_UNTIL, 480, until],
    ];
    io.reserve = (quote) => reserve(db, quote, time, windows);
    io.cooldown = () => db("INSERT OR REPLACE INTO meter VALUES('cooldown',1,?)", time + 6 * 3600000);
    cfg.OPENAI_API_KEY = OPENAI_API_KEY;
  }
  return cfg;
}

// All reads and writes happen synchronously on the single Inbox. Amounts are
// micro-USD. Preserve both old request counters and their $0.002 reservations.
function reserve(db, quote, now, windows) {
  if (db("SELECT id FROM meter WHERE id='cooldown' AND until_ms>?", now).length) return;
  const read = (key) => db("SELECT amount FROM meter WHERE id=?", key)[0]?.amount;
  const holds = [];
  let available = Infinity;
  for (const [key, attempts, until] of windows) {
    const count = read(key) ?? 0;
    const cost = read("usd:" + key) ?? count * 2000;
    if (count >= attempts) return;
    available = Math.min(available, attempts * 2000 - cost);
    holds.push([key, count, cost, until]);
  }
  const price = typeof quote === "function" ? quote(available) : quote;
  if (!Number.isSafeInteger(price) || price <= 0 || price > available) return;
  for (const [key, count, cost, until] of holds) {
    db("INSERT OR REPLACE INTO meter VALUES(?,?,?)", key, count + 1, until);
    db("INSERT OR REPLACE INTO meter VALUES(?,?,?)", "usd:" + key, cost + price, until);
  }
  // No settlement on timeout or missing usage. The entire hold stays spent.
  let settled = false;
  return (actual) => {
    if (settled || !Number.isSafeInteger(actual) || actual < 1) return;
    settled = true;
    for (const [key] of windows)
      db("UPDATE meter SET amount=amount+? WHERE id=?", actual - price, "usd:" + key);
  };
}
