import test from "node:test";
import assert from "node:assert/strict";
import { townForecast, describeWeather, forecast, weatherUrl } from "../src/forecast.mjs";
import { rainPlan, chartData } from "../src/rain.mjs";
import { digest } from "../src/digest.mjs";
import { respond } from "../src/respond.mjs";
import { cityChange } from "../src/places.mjs";
import { forecastSample } from "./weather-fixture.mjs";
const now = new Date("2026-12-19T14:36Z"),
  date = "2026-12-20";
function table(values = [100, 90, 90, 100, 100, 70, 40, 30]) {
  const hours = values.map((v, i) => "D2H" + String(i * 3).padStart(2, "0"));
  return (
    '<th id="PC3_D1" headers="PC3_D">12/19<br></th><th id="PC3_D2" headers="PC3_D" colspan="23">12/20<br></th>' +
    hours
      .map((h, i) => {
        const k = (i === 7 ? "PC3_D3" : "PC3_D2") + " PC3_" + h;
        return (
          '<td headers="PC3_T ' +
          k +
          '"><span class="tem-C is-active">' +
          (i < 2 ? 18 : i < 6 ? 16 : 14) +
          "</span></td>" +
          '<td colspan="3" headers="PC3_Wx ' +
          k +
          '"><img title="短暫雨"></td>' +
          '<td colspan="3" headers="PC3_Po ' +
          k +
          '">' +
          values[i] +
          "%</td>"
        );
      })
      .join("")
  );
}
test("CWA first, honor actual hour on midnight boundaries, exclude expired slots", async () => {
  const fetch = async (url) => {
    assert.match(url, /cwa.gov.tw.*6300200_3hr_PC.html/);
    return new Response(table());
  };
  const f = await forecast(date, { fetch, now }, "台北");
  assert.equal(f.source, "中央氣象署");
  assert.equal(f.degrees, "14–16°C");
  assert.equal(f.periods.at(-1).end, 24);
  assert.equal(rainPlan(f).headline, "06:00–18:00");
  assert.match(rainPlan(f).detail, /18 點後.*30–40%/);
  const evening = await forecast(date, { fetch, now: new Date("2026-12-20T11:10Z") });
  assert.equal(rainPlan(evening).headline, "19:00–24:00");
  const dry = townForecast(table(Array(8).fill(10)), date, "台北");
  assert.match(rainPlan(dry).headline, /機率低/);
});
test("gaps stay separate, weaker intervals never become definite stopping times", () => {
  const f = townForecast(table([0, 10, 80, 70, 10, 90, 50, 10]), date, "台北");
  assert.equal(rainPlan(f).headline, "06:00–12:00\n15:00–18:00");
  assert.doesNotMatch(JSON.stringify(rainPlan(f)), /停雨|雨停|持續/);
  assert.equal(chartData(f.periods).length, 6);
});
test("a changed, partial or stale CWA table uses one independent fallback", async () => {
  const body = table();
  for (const [html, last] of [
    [body.replace("12/20", "12/15")],
    [body.replace("70%", "--")],
    [body.replace("70%", "170%")],
    [body, "Fri, 18 Dec 2026 00:00:00 GMT"],
    ["<html>blocked</html>"],
  ]) {
    const calls = [];
    const f = await forecast(date, {
      now,
      fetch: async (url) => {
        calls.push(url);
        if (url.includes("cwa.gov.tw"))
          return new Response(html, { headers: last ? { "last-modified": last } : {} });
        return forecastSample(date, true);
      },
    });
    assert.equal(f.source, "Open-Meteo");
    assert.equal(calls.length, 2);
    assert.equal(calls[1], weatherUrl());
  }
});
test("Open-Meteo labels the preceding hour, including tomorrow midnight; null is not dry", async () => {
  const r = await forecastSample(date, true).json();
  r.hourly.precipitation_probability.fill(0);
  for (const h of [6, 16, 24]) r.hourly.precipitation_probability[h] = 63;
  const f = describeWeather(r, date);
  assert.equal(rainPlan(f).headline, "15:00–16:00\n23:00–24:00");
  assert.equal(chartData(f.periods)[3].rain, 63);
  r.hourly.precipitation_probability[18] = null;
  assert.equal(describeWeather(r, date).periods.length, 0);
  assert.equal(new URL(weatherUrl()).searchParams.get("forecast_days"), "3");
});
test("district questions and follow-ups stay scoped to the right forecast", async () => {
  const state = {},
    calls = [];
  const ask = async (text) =>
    (
      await respond(
        { type: "message", message: { type: "text", text } },
        state,
        {},
        {
          now,
          city: "台北",
          fetch: async (url) => {
            calls.push(url);
            return new Response(table());
          },
        },
      )
    )[0];
  assert.equal(cityChange("天氣設為台北市大安區"), "大安區");
  assert.match((await ask("明天台大幾點到幾點會下雨？")).altText, /大安區.*06:00–18:00/);
  assert.match((await ask("雨會下到幾點？")).altText, /大安區.*18:00/);
  assert.match((await ask("那下午呢")).altText, /大安區.*12:00–18:00/);
  assert.ok(calls.every((u) => u.includes("6300300_3hr_PC")));
  assert.match((await ask("明天台北市松山區天氣")).altText, /松山區/);
  assert.ok(calls.at(-1).includes("6300100_3hr_PC"));
  assert.equal((await ask("今天早上會下雨嗎")).type, "text");
});
test("a specific departure time uses its official three-hour slot, including spoken follow-ups", async () => {
  const state = {};
  const ask = async (text) =>
    (
      await respond(
        { type: "message", message: { type: "text", text } },
        state,
        {},
        { now, fetch: async () => new Response(table()) },
      )
    )[0];
  assert.match((await ask("明天台大天氣")).altText, /大安區/);
  for (const clock of [
    "那晚上七點呢？",
    "19:30 呢？",
    "明晚七點半會下雨嗎？",
    "那晚上７點呢？",
    "那，晚上七點半呢？",
  ]) {
    const answer = await ask(clock);
    assert.match(answer.altText, /大安區 12\/20.*18:00–21:00.*40%/);
    assert.doesNotMatch(answer.altText, /06:00|15:00|90%/);
  }
  assert.match((await ask("下午四點會下雨嗎？")).altText, /15:00–18:00.*70%/);
  assert.match((await ask("明天早上八點要帶傘嗎")).altText, /06:00–09:00.*90%/);
  assert.match((await ask("今晚十二點會下雨嗎")).altText, /12\/20.*00:00–03:00/);
  assert.match((await ask("明天凌晨十二點會下雨嗎")).altText, /00:00–03:00.*100%/);
  assert.match((await ask("明天下午三點到六點會下雨嗎")).altText, /15:00–18:00.*70%/);
  assert.doesNotMatch(JSON.stringify(await ask("七點要吃什麼？")), /氣象署/);
});
test("fallback uses the requested hour's weather and never imports storms from another time", async () => {
  const data = await forecastSample(date, true).json();
  data.hourly.weather_code = Array(25).fill(95);
  data.hourly.weather_code[20] = 0;
  data.hourly.precipitation_probability[20] = 1;
  data.hourly.temperature_2m = Array(25).fill(16);
  const [result] = await respond(
    { type: "message", message: { type: "text", text: "明天台南十九點半會不會下雨？" } },
    {},
    {},
    { now, fetch: async () => Response.json(data) },
  );
  assert.match(result.altText, /19:00–20:00.*最高 1%/);
  assert.match(JSON.stringify(result), /晴/);
  assert.doesNotMatch(JSON.stringify(result), /陣雨|雷雨/);
});

test("Workers can fetch both sources for the 08:17 digest and direct weather replies", async () => {
  for (const source of ["中央氣象署", "Open-Meteo"]) {
    const io = {
      now: new Date(date + "T00:17Z"),
      deferMissing: true,
      async fetch(url) {
        if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
        if (url.includes("cwa.gov.tw"))
          return source === "中央氣象署" ? new Response(table()) : new Response(null, { status: 503 });
        return forecastSample(date, true);
      },
    };
    const [morning] = await digest(date, {}, io);
    const [reply] = await respond(
      { type: "message", message: { type: "text", text: "台北天氣" } },
      {},
      {},
      io,
    );
    assert.equal(morning?.contents?.type, "carousel");
    assert.equal(reply?.contents?.type, "bubble");
    for (const card of [morning, reply]) assert.ok(card.altText.includes(source));
  }
});
