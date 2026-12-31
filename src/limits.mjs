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

// Wrap only actual inference. Reading a menu or checking the weather costs no chat turn.
export function prepareAI(env, io, db, id, ownerText) {
  const { OPENAI_API_KEY, ...cfg } = env;
  const time = io.now.valueOf();
  const today = dateInTaipei(io.now);
  if (db("SELECT id FROM meter WHERE id='free-limit' AND until_ms>?", time).length) {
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
            db("INSERT OR REPLACE INTO meter VALUES('free-limit',1,?)", (Math.floor(time / day) + 1) * day);
          }
          return null;
        }
      },
    };
  }
  const until = Date.parse(env.OPENAI_GRANT_UNTIL);
  if (ownerText && OPENAI_API_KEY && env.OPENAI_MODE === "text-backup" && until > time) {
    // Each bounded request reserves $0.002 even on timeout. No retries or refunds.
    // Counters are shared across the single Inbox and survive session clears.
    io.reserve = () => {
      if (io.limit === "chat" || db("SELECT id FROM meter WHERE id='cooldown'").length) return false;
      const period = "grant:" + env.OPENAI_GRANT_UNTIL;
      if (db("SELECT id FROM meter WHERE id=? AND amount>=480", period).length) return false;
      if (!charge(db, "backup:" + today, 1, 24, time + 2 * day)) return false;
      return charge(db, period, 1, 480, until);
    };
    io.cooldown = () => db("INSERT OR REPLACE INTO meter VALUES('cooldown',1,?)", time + 6 * 3600000);
    cfg.OPENAI_API_KEY = OPENAI_API_KEY;
  }
  return cfg;
}
