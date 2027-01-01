import { cityChange, normalizeCityText } from "./places.mjs";
import { queryOnly, wantsSearch } from "./voice.mjs";

export const vocabulary = "台灣繁體中文。小雲，台北天氣、早報、台大行事曆、玩球和紙箱。";

// Keep ordinary chat intact. Strip an optional vocative in front of a request.
// Never try to rewrite names mentioned in the middle of a sentence.
export function utterance(value, voice = false) {
  let t = String(value || "")
    .trim()
    .slice(0, 2000);
  if (voice) {
    const vocabularyPairs = [
      ["天气", "天氣"],
      ["设为", "設為"],
      ["设置", "設定"],
      ["带伞", "帶傘"],
      ["下雨吗", "下雨嗎"],
      ["几点", "幾點"],
      ["几时", "幾時"],
      ["暂停", "暫停"],
      ["早报", "早報"],
      ["恢复", "恢復"],
      ["地点", "地點"],
      ["记忆", "記憶"],
      ["刚才", "剛才"],
      ["什么时候", "什麼時候"],
      ["行事历", "行事曆"],
      ["纸箱", "紙箱"],
      ["新闻", "新聞"],
    ];
    for (const [from, to] of vocabularyPairs) t = t.replaceAll(from, to);
    t = t.replace(/^小[芸云](?=[，,、。\s]|$)/u, "小雲");
    t = t.replace(/[，,、。！？!?\s]+$/u, "");
  }
  t = t.replace(/^(?:小[雲昀]|阿雲)[，,、。！!\s]+(?=\S)/u, "");
  t = t.replace(
    /^(?:小[雲昀]|阿雲)(?=台[北中南]|臺[北中南]|今天|明天|明早|陪我|早報|天氣|台大|臺大|白球|玩球|紙箱|幫我查|(?:暫停|恢復)?主動找我)/u,
    "",
  );
  return t;
}

export function pauseRequest(t) {
  if (/^(?:暫停早報|取消早報|停止推播)$/.test(t)) return true;
  if (/^(?:恢復早報|繼續早報)$/.test(t)) return false;
  return null;
}

export function visitRequest(t) {
  if (/^(?:暫停|停止|不要|別再)主動找我[！!。]*$/.test(t)) return true;
  if (/^(?:恢復|繼續|可以)?主動找我[！!。]*$/.test(t)) return false;
  return null;
}
export const forgetRequest = (t) => /^(?:忘掉剛才|清除記憶|\/forget)$/.test(t);

// A recognition error should never change a saved preference, remove conversation
// state or send a spoken query to a search service. Only tapping the reply or
// typing it invokes the ordinary text path.
export function confirmSpoken(t) {
  const visits = visitRequest(t);
  if (visits !== null) return visits ? ["暫停主動找我", "確認暫停"] : ["主動找我", "確認開啟"];
  if (forgetRequest(t)) return ["忘掉剛才", "清除短期對話"];
  if (pauseRequest(t) === true) return ["暫停早報", "確認暫停"];
  if (pauseRequest(t) === false) return ["恢復早報", "確認恢復"];
  const picked = cityChange(normalizeCityText(t));
  if (typeof picked === "string")
    return picked ? ["天氣設為" + picked, "改成" + picked] : ["清除地點", "清除地點"];
  if (wantsSearch(t)) {
    const q = queryOnly(t);
    if (q) return ["查一下 " + q, "確認搜尋"];
  }
  return null;
}
