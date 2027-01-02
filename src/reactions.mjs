import { recentTurns, say } from "./character.mjs";
import { text } from "./messages.mjs";
import { stop } from "./offline.mjs";

// LINE's animated pack 11537. Never take a package, ID or URL from the model.
const pack = {
  hug: ["52002737", "抱抱"],
  heart: ["52002743", "愛心"],
  night: ["52002761", "晚安"],
  cheer: ["52002734", "慶祝"],
  hello: ["52002738", "打招呼"],
  shy: ["52002747", "害羞"],
  wow: ["52002752", "好厲害"],
};
export const moods = ["none", ...Object.keys(pack)];
const quiet =
  /難過|想哭|哭哭|傷心|過世|生病|生氣|不舒服|不開心|好累|壓力|害怕|分手|道歉|對不起|真的很煩|沒考上|不及格|失敗|認真|出事|失去|走了|疼|痛/;
const cues = [
  ["night", /晚安|睡了|去睡|睡覺|好夢/],
  ["hug", /抱抱|抱我|抱你|抱一下|抱緊|給你抱|要抱|擁抱|靠著|摟住/],
  ["heart", /我愛|好愛|喜歡你|我也愛|親親|啾|愛心|想你|[❤💕🩷😘]/u],
  ["cheer", /考上|錄取|成功了|做到了|得獎|恭喜|贏了|過關|慶祝|生日快樂|🎉/u],
  ["hello", /早安|哈囉|回來了|我到家了|打招呼/],
  ["shy", /害羞|不好意思|好乖|被你發現|好可愛|好聰明/],
  ["wow", /好厲害|太厲害|好漂亮|好棒|哇[！!]|太強/],
];

// Sticker keywords vary across LINE clients. Only pass a known meaning, never arbitrary metadata.
export function stickerText(msg) {
  const words = Array.isArray(msg.keywords) ? msg.keywords.slice(0, 15).join(" ") : "";
  const known = msg.packageId === "11537" && Object.values(pack).find(([id]) => id === msg.stickerId);
  const meaning = [
    [/哭|傷心|難過|sad|cry|tears/i, "哭哭"],
    [/生氣|怒|angry|mad\b/i, "生氣"],
    [/抱|hug|cuddle/i, "抱抱"],
    [/愛心|親親|love|kiss|heart/i, "愛心"],
    [/晚安|睡|sleep|good ?night/i, "晚安"],
    [/恭喜|慶祝|congrats|celebrat/i, "慶祝"],
    [/招呼|嗨|hello|wave|hi\b/i, "打招呼"],
    [/害羞|shy|blush/i, "害羞"],
    [/哈哈|大笑|laugh|haha/i, "大笑"],
    [/感謝|謝謝|thank/i, "謝謝"],
  ].find(([re]) => re.test(words))?.[1];
  const hint = known?.[1] || meaning;
  return hint ? "（傳了一張" + hint + "的貼圖）" : "（傳了一張貼圖，沒有表情資訊）";
}

export function bubbles(t, answer, state, io) {
  const parts = answer.trim().split(/\n\s*\n/);
  const split = parts.length === 2 && parts.every((s) => s.length <= 90) && parts[0] !== parts[1];
  const messages = split ? parts.map(text) : [say(t, answer)];
  const exchange = t + "\n" + answer;
  if (
    quiet.test(exchange) ||
    stop.test(answer) ||
    stop.test(t) ||
    quiet.test(recentTurns(state, io.now).at(-2)?.[0] || "") ||
    /不要|不想|不准|別再|不可以|不用貼圖|沒有表情資訊/.test(t) ||
    answer.length > 100 ||
    state.count - (state.lastSticker ?? -10) < 4
  )
    return messages;
  const mood = io.sticker ?? cues.find(([, re]) => re.test(t) && re.test(answer))?.[0];
  if (cues.some(([m, re]) => m === mood && re.test(exchange))) {
    messages.push({ type: "sticker", packageId: "11537", stickerId: pack[mood][0] });
    state.lastSticker = state.count;
  }
  return messages;
}
