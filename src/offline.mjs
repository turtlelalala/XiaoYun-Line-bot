import { quick, text } from "./messages.mjs";

const key = (s) => s.normalize("NFKC").replace(/[\p{P}\s～~]/gu, "");
const listening =
  /^(?:嗯|好)?(?:我(?:有)?(?:在聽|聽到|聽著)(?:了)?(?:你?繼續[講說])?|你?繼續[講說])[喔啊吧呀]*$/;

export function filler(s) {
  const line = key(s);
  return listening.test(line) || line === "眼睛還閉著耳朵轉了過來" || line === "抬起頭來看你";
}

export function stuck(t, answer, turns = []) {
  if (!answer) return true;
  const line = key(answer);
  const recent = turns.slice(-4);
  if (recent.some(([, a]) => key(a) === line)) return true;
  // Acknowledging an invitation to listen is fine once. It can't answer a question.
  return filler(answer) && (recent.some(([, a]) => filler(a)) || !/想跟你[說講]|聽我[說講]|你在聽/.test(t));
}

export const stop =
  /(?:(?<!要)不要|別|(?<!想)不想|不可以|不准|不能|不給|沒有要).{0,4}(?:摸|抱|親|碰|靠近)|[摸抱親]夠了|不[摸抱親]了|放開我|^(?:先|還是)?不要(?:了|啦|喔)?[。！!]?$/;
const kiss = /親親|親(?:你|我|小[雲昀]|一[口下個]|好|嗎|嘛)|[要能給]親|啾咪|[😘💋]/u;
const praise = /可愛|好乖|好聰明|(?:好|[那這]麼)寶[寶貝]/;
const nickname = /^(?:小[雲昀]|阿雲|寶[寶貝]|小?貓[貓咪]?){1,3}[呀啊啦喔欸]*[💗💕🩷❤️~]*$/u;
const again =
  /^(?:那|到底|所以)?(?:要不要|要嗎|好不好|可以嗎|真的嗎|要|再一次|再一[次口下個])[啊呀嘛嗎啦呢喔哦]*$/;
const belly =
  /^(?:小[雲昀]|你|貓貓)?的?肚[皮肚子][呀啊喔]*$|摸(?:摸|一下)?(?:你的?|小[雲昀]的?)?肚[皮肚子]|肚[皮肚子].{0,4}摸/;
const petAgain =
  /^(?:那|我|可以|再|給我|讓我|就|大|小|輕輕){0,3}摸[摸一下好不可以嗎嘛啊啦呢]*\p{Extended_Pictographic}*$/u;
const replies = [
  [stop, ["好，停了。", "好，我不動。"]],
  [nickname, ["嗯？", "叫我幹嘛。", "（轉過一邊耳朵。）"]],
  [/^(?:我)?(?:到家|回來)[啦了囉]*$/, ["回來了喔！", "（尾巴翹起來，跟著你往裡面走。）"]],
  [/不要走|別走|不想講話/, ["嗯，我在。", "好。"]],
  [/陪我|靠近一點|累|難過|不開心|想哭|壓力|好煩/, ["好，我在。", "（挨著你趴下來。）", "我陪你躺一下。"]],
  [kiss, ["（把額頭偏過來一點。）", "鼻子留給我。", "親夠了，換我洗臉。"]],
  [/抱(?!歉|怨|負)/, ["抱可以，腳要有地方踩。", "（只把兩隻前腳搭上來。）", "先別抱，我自己走。"]],
  [belly, ["（翻了個身，背靠著你。）", "肚子不給摸。", "下巴可以。"]],
  [/摸/, ["下巴這邊。", "（把你的手頂回頭上。）", "再摸一下。"]],
  [/愛我/, ["愛啊。", "嗯，很愛。"]],
  [/想我|喜歡我/, ["嗯。", "有啊。"]],
  [/想你|喜歡你|愛你/, ["我也是。", "那你過來坐。"]],
  [praise, ["嗯。", "我知道啊。", "（尾巴尖翹了一下。）"]],
  [/沒接到|沒撲到|沒抓到/, ["再一次。", "這次我蹲近一點。"]],
  [/晚安|睡覺/, ["好，晚安。", "（在你旁邊踩了兩下被子。）"]],
  [/早安/, ["早。", "你醒了喔。"]],
];

// Resolve a short follow-up only against the immediately preceding exchange.
export function localAnswer(t, turns = []) {
  const [last = "", reply = ""] = turns.at(-1) || [];
  const line = key(t);
  let topic = line;
  if (
    !stop.test(last) &&
    (again.test(line) || petAgain.test(line)) &&
    (belly.test(key(last)) || /肚.{0,3}不給/.test(reply))
  )
    topic = "肚皮";
  else if (again.test(line) && !stop.test(last)) {
    if (kiss.test(last) || /親這邊|額頭往你/.test(reply)) topic = "親親";
    else if (/抱|摸/.test(last)) topic = last;
  }
  const choices =
    replies.find(([pattern]) => pattern.test(topic))?.[1] ||
    (/^(?:對|是|好|嗯)[啊呀啦喔哦]*$/.test(line) && praise.test(last) ? ["（尾巴尖慢慢勾起來。）"] : []);
  return choices.find((s) => !turns.some(([, a]) => key(a) === key(s)));
}

export function unavailable(limit, repeated, noHold = false) {
  const message =
    limit === "daily"
      ? (noHold ? "這次沒能用上主要模型，免費備援的額度也暫時受限。" : "免費聊天額度暫時受限。") +
        "晚點再傳，我會再試。"
      : limit === "chat"
        ? "今天這裡的聊天次數用完了，過午夜就能再試。"
        : repeated
          ? "我剛才一直在重複，沒接上你那句。"
          : "剛剛沒接上，晚一點再試試。";
  return quick(text(message), [["陪我一下"], ["聽呼嚕", "呼嚕"], ["玩球"]]);
}
