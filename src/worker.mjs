import { scheduleTable, register, deliverMorning, slotFor } from "./schedule.mjs";
import { digest } from "./digest.mjs";
import { dateInTaipei } from "./calendar.mjs";
import { readRequest, loadPref, scheduleRequest } from "./preferences.mjs";
import { verify } from "./vault.mjs";
import { eligible, handle, tables, prune } from "./line.mjs";

export class Inbox {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.db = (q, ...args) => ctx.storage.sql.exec(q, ...args).toArray();
    tables(this.db);
    scheduleTable(this.db);
    this.queues = new Map();
  }
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/register") {
      const roster = await req.json();
      this.ctx.storage.transactionSync(() => register(this.db, roster));
      return new Response(null, { status: 204 });
    }
    if (path === "/tick") {
      await deliverMorning(this.db, this.env);
      return new Response(null, { status: 204 });
    }
    if (path === "/preference") {
      const id = await req.text();
      const headers = { "Cache-Control": "no-store" };
      if (id === "weather") {
        // Signed dry run, fixed public Taipei forecast. No recipient, preferences or private dates.
        const forecasts = new Map();
        const [card] = await digest(
          dateInTaipei(),
          { PUBLIC_ORIGIN: this.env.PUBLIC_ORIGIN || this.env.AUDIO_BASE_URL },
          { fetch, forecasts, deferMissing: true },
        );
        if (!card) return new Response(null, { status: 503, headers });
        return Response.json({ card, source: forecasts.get("台北").source }, { headers });
      }
      const row = slotFor(this.db, id);
      const sent = row?.sent === dateInTaipei();
      return Response.json(
        { ...loadPref(this.db, id), sent, slot: row?.slot, mode: row?.mode, ready: row?.ready === 1 },
        { headers },
      );
    }
    const e = await req.json();
    const cfg = { ...this.env, AUDIO_BASE_URL: this.env.AUDIO_BASE_URL || this.env.PUBLIC_ORIGIN };
    // Only serialize events that read and write the same conversation.
    const key = e.source.userId;
    const previous = this.queues.get(key) ?? Promise.resolve();
    const result = previous.then(() => handle(e, cfg, this.db));
    const tail = result.catch(() => {});
    this.queues.set(key, tail);
    try {
      if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + 3600000);
      await result;
      return new Response("ok");
    } catch {
      return new Response("failed", { status: 502 });
    } finally {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    }
  }
  async alarm() {
    prune(this.db, Date.now());
    if (
      this.db("SELECT id FROM sessions LIMIT 1").length ||
      this.db("SELECT id FROM receipts LIMIT 1").length
    )
      await this.ctx.storage.setAlarm(Date.now() + 3600000);
  }
}
export default {
  async scheduled(event, env, ctx) {
    const inbox = env.INBOX.get(env.INBOX.idFromName("line"));
    ctx.waitUntil(
      inbox.fetch("https://internal/tick", { method: "POST" }).then((res) => {
        if (!res.ok) throw Error("schedule unavailable");
      }),
    );
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && ["/", "/healthz"].includes(url.pathname))
      return new Response("XiaoYun 2");
    if (
      ["GET", "HEAD"].includes(request.method) &&
      /^\/static\/audio\/meows\/[a-z_]+\.m4a$/.test(url.pathname)
    ) {
      url.pathname = url.pathname.slice(7);
      return env.ASSETS.fetch(new Request(url, request));
    }
    if (url.pathname === "/schedule") {
      const roster = await scheduleRequest(request, env.MORNING_KEY, Date.now(), env.DELIVERY_SEAL);
      if (!roster) return new Response(null, { status: 404 });
      const inbox = env.INBOX.get(env.INBOX.idFromName("line"));
      return inbox.fetch("https://internal/register", { method: "POST", body: JSON.stringify(roster) });
    }
    if (url.pathname === "/morning") {
      const id = await readRequest(request, env.MORNING_KEY);
      if (!id) return new Response(null, { status: 404 });
      const inbox = env.INBOX.get(env.INBOX.idFromName("line"));
      return inbox.fetch("https://internal/preference", { method: "POST", body: id });
    }
    if (url.pathname !== "/callback" || request.method !== "POST") return new Response(null, { status: 404 });
    if (!env.LINE_CHANNEL_SECRET || !env.LINE_CHANNEL_ACCESS_TOKEN)
      return new Response(null, { status: 503 });
    if (Number(request.headers.get("content-length")) > 1048576) return new Response(null, { status: 413 });
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 1048576) return new Response(null, { status: 413 });
    if (!(await verify(bytes, request.headers.get("x-line-signature"), env.LINE_CHANNEL_SECRET)))
      return new Response(null, { status: 401 });
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!Array.isArray(body?.events)) return new Response(null, { status: 400 });
    const list = body.events.filter((e) => eligible(e, env));
    if (list.length) {
      const inbox = env.INBOX.get(env.INBOX.idFromName("line"));
      // Forward chats independently. Within one batch, submit events in arrival order.
      for (const events of Map.groupBy(list, (e) => e.source.userId).values()) {
        ctx.waitUntil(
          (async () => {
            for (const e of events) {
              const r = await inbox.fetch("https://internal/event", {
                method: "POST",
                body: JSON.stringify(e),
              });
              if (!r.ok) console.warn("LINE delivery failed");
            }
          })(),
        );
      }
    }
    return new Response("OK");
  },
};
