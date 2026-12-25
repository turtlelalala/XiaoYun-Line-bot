import { forecastSample } from "./weather-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { occasion } from "../src/digest.mjs";
import { morningBatch, retryKey } from "../src/delivery.mjs";
const settings = {
  LINE_CHANNEL_ACCESS_TOKEN: "dummy",
};
const owner = { uid: "U" + "0".repeat(32), slot: "owner", mode: "daily" };
const now = new Date("2026-12-19T00:17Z");
const fake = (quota = { type: "limited", value: 200 }, usage = { totalUsage: 0 }) => {
  const calls = [];
  return {
    calls,
    fetch: async (url, opts) => {
      calls.push([url, opts]);
      if (url.includes("open-meteo")) return forecastSample();
      if (url.includes("/profile/")) return Response.json({ userId: owner.uid });
      if (url.endsWith("/info")) return Response.json({ displayName: "小雲" });
      if (url.endsWith("/quota")) return Response.json(quota);
      if (url.endsWith("/consumption")) return Response.json(usage);
      if (url.endsWith("/message/push")) return Response.json({ sentMessages: [{ id: "stub" }] });
      if (url.includes("/validate/")) return Response.json({});
      return new Response("", { status: 500 });
    },
  };
};
test("default off, one recipient, deterministic daily retry key", async () => {
  const io = fake();
  assert.equal(await morningBatch(settings, io, now)({}, () => true), "off");
  assert.equal(io.calls.length, 0);
  assert.equal(await morningBatch(settings, io, now)(owner, () => false), "cancelled");
  assert.equal(
    await morningBatch(settings, io, new Date("2026-12-19T14:00Z"))(owner, () => true),
    "outside-window",
  );
  assert.equal(await morningBatch(settings, io, now)(owner, () => true), "accepted");
  assert.equal(io.calls.filter(([url]) => url.includes("broadcast")).length, 0);
  const [url, opts] = io.calls.at(-1);
  assert.match(url, /message\/push$/);
  assert.equal(JSON.parse(opts.body).to, owner.uid);
  assert.equal(opts.headers["X-Line-Retry-Key"], await retryKey("2026-12-19"));
  assert.notEqual(await retryKey("2026-12-19"), await retryKey("2026-12-20"));
});
test("unknown, paid, malformed and almost exhausted plans stop before send", async () => {
  for (const [quota, usage] of [
    [{}, {}],
    [{ type: "none" }, {}],
    [{ type: "limited", value: 201 }, {}],
    [undefined, { totalUsage: 195 }],
    [undefined, {}],
    [undefined, { totalUsage: -1 }],
  ]) {
    const io = fake(quota, usage);
    assert.equal(await morningBatch(settings, io, now)(owner, () => true), "quota-guard");
    assert.equal(io.calls.filter(([url]) => url.endsWith("/push")).length, 0);
  }
});
test("holiday mode does not repeat an entire vacation, verification only validates", async () => {
  const io = fake();
  assert.equal(
    await morningBatch(settings, io, now)({ ...owner, mode: "holidays" }, () => true),
    "normal-day",
  );
  assert.equal(occasion("2027-01-10").length, 0);
  assert.equal(occasion("2026-12-28").length, 2);
  assert.equal(await validate(settings, io), "validated");
  assert.ok(io.calls.some(([url]) => url.includes("validate/push")));
  assert.ok(io.calls.every(([url]) => !url.endsWith("/message/push")));
});
import { validate } from "../src/check.mjs";
test("API validation and webhook probe contain no recipients", async () => {
  const calls = [];
  const io = {
    fetch: async (url, req) => {
      calls.push(url);
      if (req.body) assert.ok(!JSON.parse(req.body).to);
      if (url.endsWith("endpoint"))
        return Response.json({ active: true, endpoint: "https://example.com/callback" });
      if (url.endsWith("/test")) return Response.json({ success: true, statusCode: 200 });
      if (url.includes("/profile/")) return Response.json({ userId: owner.uid });
      if (url.endsWith("/info")) return Response.json({ displayName: "小雲" });
      if (url.includes("/validate/")) return Response.json({});
      if (url.endsWith("/quota")) return Response.json({ type: "limited", value: 100 });
      if (url.endsWith("/consumption")) return Response.json({ totalUsage: 3 });
      return new Response("", { status: 404 });
    },
  };
  assert.equal(await validate(settings, io, true), "validated");
  assert.equal(calls.filter((u) => u.includes("/validate/reply")).length, 3);
  assert.ok(calls.every((u) => !u.endsWith("/message/push") && !u.endsWith("/message/reply")));
});

test("one account check per batch, one remaining free push cannot serve two recipients", async () => {
  const io = fake({ type: "limited", value: 500 }, { totalUsage: 94 });
  const send = morningBatch(settings, io, now);
  assert.equal(await send(owner, () => true), "accepted");
  assert.equal(await send({ ...owner, uid: "U" + "a".repeat(32), slot: "guest" }, () => true), "quota-guard");
  for (const path of ["/info", "/quota", "/consumption", "/message/push"])
    assert.equal(io.calls.filter(([url]) => url.endsWith(path)).length, 1);
});
test("require LINE receipts, accept only documented duplicate acknowledgments", async () => {
  for (const [res, accepted] of [
    [Response.json({}), false],
    [new Response(null, { status: 409 }), false],
    [new Response(null, { status: 409, headers: { "x-line-accepted-request-id": "mock" } }), true],
  ]) {
    const io = fake(),
      forward = io.fetch;
    io.fetch = (u, opt) => (u.endsWith("/message/push") ? res : forward(u, opt));
    const result = morningBatch(settings, io, now)(owner, () => true);
    if (accepted) assert.equal(await result, "duplicate");
    else await assert.rejects(result);
  }
});

test("on outage only the owner gets a calendar at the last attempt, never an error push", async () => {
  const io = fake(),
    forward = io.fetch;
  io.fetch = (u, o) => (u.includes("open-meteo") ? Response.json({}) : forward(u, o));
  for (const minute of [17, 27, 29, 37]) {
    const time = new Date("2026-12-19T00:" + minute + ":00Z");
    const send = morningBatch(settings, io, time);
    assert.equal(await send(owner, () => true), minute === 37 ? "accepted" : "weather-unavailable");
    const guest = { ...owner, slot: "guest", uid: "U" + "b".repeat(32) };
    assert.equal(await send(guest, () => true), "weather-unavailable");
  }
  const sent = io.calls.filter(([url]) => url.endsWith("/message/push"));
  assert.equal(sent.length, 1);
  assert.match(sent[0][1].body, /氣象署/);
  assert.doesNotMatch(sent[0][1].body, /°C|沒拿到/);
  assert.equal(JSON.parse(sent[0][1].body).messages[0].contents.type, "bubble");
});
test("two users in the same city share a single weather lookup, never their personal page", async () => {
  const io = fake(),
    send = morningBatch(settings, io, now);
  await send(owner, () => true);
  await send({ ...owner, slot: "guest", uid: "U" + "a".repeat(32) }, () => true);
  assert.equal(io.calls.filter(([url]) => url.includes("open-meteo")).length, 1);
  const messages = io.calls
    .filter(([url]) => url.endsWith("/message/push"))
    .map(([, opt]) => JSON.parse(opt.body).messages[0]);
  assert.deepEqual(
    messages.map((m) => m.contents.type),
    ["carousel", "bubble"],
  );
});
