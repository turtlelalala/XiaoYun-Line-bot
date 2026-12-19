import { hourText } from "./forecast.mjs";

const time = (n) => hourText(n) + ":00";
const range = (p) => time(p.start) + "–" + time(p.end);
function spread(periods) {
  const values = periods.map((p) => p.rain);
  const low = Math.min(...values),
    high = Math.max(...values);
  return (low === high ? String(low) : low + "–" + high) + "%";
}
// These are presentation cutoffs, not promises of continuous rain or intensity.
// A dry gap always starts a new interval, even between two high probabilities.
export function rainPlan({ periods, rain, condition }) {
  const wet = /雪/.test(condition) ? "降雪" : "下雨";
  const kind = wet === "下雨" ? "降雨" : "降雪";
  if (!periods.length)
    return {
      label: "全日最高" + kind + "機率",
      headline: Math.round(rain) + "%",
      detail: "分時預報不完整，暫時看不出時段。",
    };
  const peak = Math.max(...periods.map((p) => p.rain));
  const threshold = peak >= 60 ? 60 : 30;
  const windows = [];
  for (const p of periods) {
    if (p.rain < threshold) continue;
    if (windows.at(-1)?.end === p.start) windows.at(-1).end = p.end;
    else windows.push({ ...p });
  }
  const start = periods[0].start,
    end = periods.at(-1).end;
  if (!windows.length)
    return { label: range({ start, end }), headline: kind + "機率低", detail: "最高 " + peak + "%。" };
  const label = (peak >= 60 ? "容易" : "可能") + wet + "的時段";
  if (windows.length > 1) return { label, headline: windows.map(range).join("\n"), detail: "" };
  const [window] = windows;
  const later = periods.filter((p) => p.start >= window.end);
  const before = periods.filter((p) => p.end <= window.start);
  let detail;
  if (later.length) {
    detail = window.end + " 點後" + kind + "機率降到 " + spread(later) + "。";
  } else if (before.length) {
    detail = window.start + " 點前" + kind + "機率 " + spread(before) + "。";
  } else {
    detail = kind + "機率 " + spread(periods) + "。";
  }
  return { label, headline: range(window), detail };
}

// Keep the full precision for the headline. Only the chart groups hourly
// fallback values to fit a phone. Its label explicitly describes the maximum.
export function chartData(periods) {
  const bars = [];
  for (const p of periods) {
    const prev = bars.at(-1);
    if (prev && Math.floor(prev.start / 3) === Math.floor(p.start / 3))
      prev.rain = Math.max(prev.rain, p.rain);
    else bars.push({ start: p.start, rain: p.rain });
  }
  return bars;
}
