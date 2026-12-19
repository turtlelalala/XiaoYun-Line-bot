import test from "node:test";
import assert from "node:assert/strict";
import { run, occasion, retryKey } from "../src/digest.mjs";
const settings = {
  YOUR_LINE_USER_ID: "U" + "0".repeat(32),
  LINE_CHANNEL_ACCESS_TOKEN: "dummy",
  PUSH_MODE: "daily",
  ACTION: "scheduled",
};
const now = new Date("2026-12-19T00:17Z");
const fake = (quota = { type: "limited", value: 200 }, usage = { totalUsage: 0 }) => {
  const calls = [];
  return {
    calls,
    fetch: async (url, opts) => {
      calls.push([url, opts]);
      if (url.includes("/profile/")) return Response.json({ userId: settings.YOUR_LINE_USER_ID });
      if (url.endsWith("/info")) return Response.json({ displayName: "小雲" });
      if (url.endsWith("/quota")) return Response.json(quota);
      if (url.endsWith("/consumption")) return Response.json(usage);
      if (url.endsWith("/push")) return Response.json({});
      return new Response("", { status: 500 });
    },
  };
};
test("default off, one recipient, deterministic daily retry key", async () => {
  const io = fake();
  assert.equal(await run({}, io, now), "off");
  assert.equal(io.calls.length, 0);
  assert.equal(await run({ ...settings, ACTION: "manual" }, io, now), "off");
  assert.equal(await run(settings, io, new Date("2026-12-19T14:00Z")), "outside-window");
  assert.equal(await run(settings, io, now), "accepted");
  assert.equal(io.calls.filter(([url]) => url.includes("broadcast")).length, 0);
  const [url, opts] = io.calls.at(-1);
  assert.match(url, /message\/push$/);
  assert.equal(JSON.parse(opts.body).to, settings.YOUR_LINE_USER_ID);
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
    assert.equal(await run(settings, io, now), "quota-guard");
    assert.equal(io.calls.filter(([url]) => url.endsWith("/push")).length, 0);
  }
});
test("holiday mode does not repeat an entire vacation, verification only validates", async () => {
  const io = fake();
  assert.equal(await run({ ...settings, PUSH_MODE: "holidays" }, io, now), "normal-day");
  assert.equal(occasion("2027-01-10").length, 0);
  assert.equal(occasion("2026-12-28").length, 2);
  assert.equal(await run({ ...settings, ACTION: "verify" }, io, now), "validated");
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
      if (url.includes("/profile/")) return Response.json({ userId: settings.YOUR_LINE_USER_ID });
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
