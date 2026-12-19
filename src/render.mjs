import { DatabaseSync } from "node:sqlite";
import { tables, handle, prune } from "./line.mjs";
import { readFileSync } from "node:fs";

process.umask(0o077);
const db = new DatabaseSync(process.env.INBOX_DB);
db.exec("PRAGMA busy_timeout=3000");
const sql = (query, ...args) => db.prepare(query).all(...args);
tables(sql);
prune(sql, Date.now());
const env = {
  ...process.env,
  AUDIO_BASE_URL: process.env.AUDIO_BASE_URL || process.env.RENDER_EXTERNAL_URL || process.env.BASE_URL,
};
let failure = false;
for (const event of JSON.parse(readFileSync(0, "utf8"))) {
  try {
    await handle(event, env, sql);
  } catch {
    failure = true;
  }
}
db.close();
if (failure) process.exitCode = 1;
