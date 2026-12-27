import { quick, text } from "./messages.mjs";
// Forecast reference points in UTC+8. Never forward a LINE location to a weather service.
export const places = {
  台北: [25.033, 121.5654, "6300200"],
  松山區: [25.05, 121.578, "6300100"],
  信義區: [25.033, 121.5654, "6300200"],
  大安區: [25.026, 121.543, "6300300"],
  中山區: [25.064, 121.533, "6300400"],
  中正區: [25.032, 121.519, "6300500"],
  大同區: [25.064, 121.514, "6300600"],
  萬華區: [25.035, 121.499, "6300700"],
  文山區: [24.989, 121.57, "6300800"],
  南港區: [25.055, 121.607, "6300900"],
  內湖區: [25.069, 121.588, "6301000"],
  士林區: [25.093, 121.519, "6301100"],
  北投區: [25.132, 121.502, "6301200"],
  新北: [25.012, 121.465],
  基隆: [25.128, 121.741],
  桃園: [24.994, 121.301],
  新竹: [24.804, 120.971],
  竹北: [24.838, 121.01],
  苗栗: [24.562, 120.821],
  台中: [24.147, 120.674],
  彰化: [24.08, 120.543],
  南投: [23.91, 120.686],
  雲林: [23.708, 120.542],
  嘉義: [23.48, 120.45],
  台南: [22.999, 120.227],
  高雄: [22.627, 120.301],
  屏東: [22.674, 120.488],
  宜蘭: [24.757, 121.753],
  花蓮: [23.99, 121.602],
  台東: [22.755, 121.15],
  澎湖: [23.566, 119.566],
  金門: [24.433, 118.318],
  馬祖: [26.16, 119.95],
  吉隆坡: [3.139, 101.687],
  檳城: [5.414, 100.329],
  怡保: [4.598, 101.09],
  新山: [1.493, 103.741],
  馬六甲: [2.19, 102.25],
  古晉: [1.55, 110.36],
  亞庇: [5.98, 116.073],
  新加坡: [1.35, 103.82],
};
export const cityName = (s) => (Object.hasOwn(places, s) ? s : "台北");
export function nearest(latitude, longitude) {
  if (![latitude, longitude].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180)
    return "";
  let city = "",
    min = 55;
  for (const [k, [lat, lon]] of Object.entries(places)) {
    if (k === "台北") continue; // Use the actual district for a location pin.
    const distance = Math.hypot(
      (lat - latitude) * 111,
      (lon - longitude) * 111 * Math.cos((latitude * Math.PI) / 180),
    );
    if (distance < min) {
      city = k;
      min = distance;
    }
  }
  return city;
}
function picker(city, district) {
  const locations = ["台北", "大安區", "新北", "新竹", "台中", "台南", "高雄", "宜蘭", "吉隆坡", "檳城"];
  return quick(
    text(
      "現在看" +
        city +
        "。可選城市、輸入「天氣設為大安區」或傳一次 LINE 位置。確認後只記預報點，不記地址或座標。\n\n「清除地點」會回到" +
        district +
        "。",
    ),
    [["分享一次位置", { type: "location" }], ...locations.map((v) => [v, "天氣設為" + v])],
  );
}

export function cityChange(clean) {
  if (/^(?:清除地點|刪除地點|清除城市|恢復台北)$/.test(clean)) return "";
  const set = clean.match(
    /^(?:天氣設為|天氣改成|天氣改為|天氣換成|設定城市|城市設為|早報改成|設定天氣|換到|換成)[:：]?(.+?)$/,
  );
  if (!set) return undefined;
  const name = set[1]
    .replace(/^台北市?(?=..區$)/, "")
    .replace(/(?:縣|市)$/, "")
    .replace(/^台大$/, "大安區");
  return Object.hasOwn(places, name) ? name : null;
}
export const normalizeCityText = (t) => t.replaceAll("臺", "台").replace(/[。，！!？?、\s]/g, "");
export function weatherRequest(msg, t, io) {
  const city = cityName(io.city);
  const district = io.district || "台北";
  if (msg.type === "location") {
    const name = nearest(msg.latitude, msg.longitude);
    if (!name)
      return {
        direct: { type: "text", text: "附近沒有收錄的城市。沒有記下你的位置。打「更換城市」可以自己選。" },
      };
    return {
      direct: quick(text("最近的預報點是" + name + "。要換成這裡嗎？只記預報點，不存座標。"), [
        ["用" + name, "天氣設為" + name],
        ["先看一次", name + "天氣"],
        ["其他城市", "更換城市"],
      ]),
    };
  }
  const clean = normalizeCityText(t);
  if (/^(?:天氣地點|設定天氣|天氣設定|更換城市|換城市|切換城市|設定城市|我的城市|換地方)$/.test(clean))
    return { direct: picker(city, district) };
  const change = cityChange(clean);
  if (change === null) return { direct: picker(city, district) };
  if (change !== undefined) {
    const selected = !change || change === "台北" ? district : change;
    if (!io.setCity)
      return { direct: text("現在無法保存地點，先打「" + selected + "天氣」看一次。") };
    io.setCity(change);
    if (!change) return { direct: text("地點設定已清除。預報回到" + district + "。") };
    return {
      direct: quick(text("記住了。以後查天氣" + (io.hasDigest ? "和早報" : "") + "都看" + selected + "。"), [
        ["現在看", "我的天氣"],
      ]),
    };
  }
  if (/後天|下週|下禮拜/.test(clean) && /天氣|雨|傘|氣溫|幾度/.test(clean))
    return { direct: { type: "text", text: "我這邊有今天和明天的預報。" } };
  if (clean.length > 80) return null;
  const query = clean.replace(/台北市?(?=..區)/, "").replace("台大", "大安區");
  const mentioned = Object.keys(places).find((v) => query.includes(v));
  const rest = mentioned ? query.replace(mentioned, "").replace(/[縣市]/, "") : query;
  const topic =
    /天氣|氣溫|幾度|下雨|降雨|雨傘|帶傘|停雨|雨(?:會|什麼時候|哪時候|幾點|大概|要|何時|下到|停|嗎)|什麼時候.*雨|何時.*雨|幾點.*雨/;
  if (!topic.test(rest) || /喜歡|討厭|好煩|心情|下雨天的|聽歌|歌詞/.test(rest)) return null;
  const tomorrow = /明天|明早|明晚|明日/.test(rest);
  const taipei = city.endsWith("區") ? city : district;
  return {
    city: mentioned === "台北" ? taipei : mentioned || city,
    tomorrow,
    explicit: !!mentioned || clean === "我的天氣",
  };
}
