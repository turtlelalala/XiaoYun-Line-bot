// Forecast reference points in UTC+8. Never forward a LINE location to a weather service.
export const places = {
  台北: [25.033, 121.5654],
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
function picker(city) {
  return {
    type: "text",
    text:
      "現在看" +
      city +
      "。傳「天氣設為台南」就會換城市，也能傳一次 LINE 位置讓我找附近的城市。只在確認後記城市，不記地址或座標。\n\n「清除地點」會回到台北。",
    quickReply: {
      items: [
        { type: "action", action: { type: "location", label: "分享一次位置" } },
        ...["台北", "新北", "新竹", "台中", "台南", "高雄", "宜蘭", "吉隆坡", "檳城"].map((v) => ({
          type: "action",
          action: { type: "message", label: v, text: "天氣設為" + v },
        })),
      ],
    },
  };
}
export function weatherRequest(msg, t, io) {
  const city = cityName(io.city);
  if (msg.type === "location") {
    const name = nearest(msg.latitude, msg.longitude);
    if (!name)
      return {
        direct: { type: "text", text: "附近沒有收錄的城市。沒有記下你的位置。打「更換城市」可以自己選。" },
      };
    return {
      direct: {
        type: "text",
        text: "離你傳的位置最近的預報點是" + name + "。要把往後的天氣換成這裡嗎？我只會記城市。",
        quickReply: {
          items: [
            { type: "action", action: { type: "message", label: "用" + name, text: "天氣設為" + name } },
            { type: "action", action: { type: "message", label: "先看一次", text: name + "天氣" } },
            { type: "action", action: { type: "message", label: "其他城市", text: "更換城市" } },
          ],
        },
      },
    };
  }
  const clean = t.replaceAll("臺", "台").replace(/[。，！!？?、\s]/g, "");
  if (/^(?:天氣地點|設定天氣|天氣設定|更換城市|換城市|切換城市|設定城市|我的城市|換地方)$/.test(clean))
    return { direct: picker(city) };
  if (/^(?:清除地點|刪除地點|清除城市|恢復台北)$/.test(clean)) {
    io.setCity?.("");
    return { direct: { type: "text", text: "地點設定已清除。預報回到台北。" } };
  }
  const set = clean.match(
    /^(?:天氣設為|天氣改成|天氣改為|天氣換成|設定城市|城市設為|早報改成|設定天氣|換到|換成)[:：]?(.+?)$/,
  );
  if (set) {
    const name = set[1].replace(/(?:縣|市)$/, "");
    if (!Object.hasOwn(places, name)) return { direct: picker(city) };
    if (!io.setCity)
      return { direct: { type: "text", text: "現在無法保存地點，先打「" + name + "天氣」看一次。" } };
    io.setCity(name);
    return {
      direct: {
        type: "text",
        text: "記住了。以後查天氣" + (io.hasDigest ? "和早報" : "") + "都看" + name + "。",
        quickReply: {
          items: [{ type: "action", action: { type: "message", label: "現在看", text: "我的天氣" } }],
        },
      },
    };
  }
  const mentioned = Object.keys(places).find((v) => clean.includes(v));
  const rest = mentioned ? clean.replace(mentioned, "").replace(/[縣市]/, "") : clean;
  if (
    /^(?:那|幫我|請問|看|查|今天|明早|明天|現在|這裡|這邊|外面|出門|我|的|一下|會|要|嗎|怎樣|如何|帶|下|有|不|今早|晚上|早上|下午|明日|今日|還|需要|請|用)*(?:天氣|下雨|帶傘|氣溫|幾度|降雨機率|雨傘)/.test(
      rest,
    )
  ) {
    if (/後天|下週|下禮拜/.test(rest))
      return { direct: { type: "text", text: "我這邊有今天和明天的預報。" } };
    return { city: mentioned || city, tomorrow: /明天|明早|明日/.test(rest) };
  }
  return null;
}
