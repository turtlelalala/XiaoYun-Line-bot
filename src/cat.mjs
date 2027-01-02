import { birthday } from "./calendar.mjs";
import { card, quick, text } from "./messages.mjs";
import { remember } from "./character.mjs";

export const choose = (choices, n = 0) => choices[((n % choices.length) + choices.length) % choices.length];
export const menu = () =>
  card("小雲　 /　 窗邊", "這支筆會自己滾欸。", "（一隻白手輕輕碰了它一下。）", [
    ["把筆接住", "接住筆"],
    ["今天帶傘嗎", "我的天氣"],
    ["看行事曆", "台大行事曆"],
    ["聽聽看", "叫一聲"],
  ]);
export const help = () =>
  quick(
    text(
      "傳「找小雲」打開選單。想玩可以傳「玩球」「紙箱」「餵小雲」或「叫一聲」。\n\n「台大行事曆」「明天天氣」查日期和預報。「更換城市」換預報地點。「暫停早報」關閉推播。打「查一下」加關鍵字找公開資料。\n\n「忘掉剛才」清掉短期對話和遊戲。",
    ),
    [["找小雲"], ["玩球"], ["翻紙箱", "紙箱"], ["聽呼嚕", "呼嚕"]],
  );

const findings = [
  ["窗簾後面", "尾巴尖在你拖鞋上一下一下地掃。", "拉拖鞋", "動了一下拖鞋", "蹲下來", "蹲下來看"],
  ["沙發底下", "我數到三顆。你那邊還有嗎？", "數給我看", "數小球", "藏一顆", "藏小球"],
  ["小紙箱", "（前腳跟臉進去了。後面半隻還站在地上。）", "換個大的", "拿大紙箱", "先別笑", "偷笑"],
];
const responses = new Map([
  ["接住筆", "你放回剛剛那邊。"],
  ["動了一下拖鞋", "（拖鞋下伸出一隻白手，勾了回去。）"],
  ["蹲下來看", "你也要躲喔？"],
  ["數小球", "一、二、三。\n欸，我肚子下面還有一顆。"],
  ["藏小球", "（鼻子湊到你握著的手上。）"],
  ["拿大紙箱", "（跨進大箱子，又把頭伸回小的那個。）"],
  ["偷笑", "等一下，還有一隻腳。"],
]);

const throws = ["球往左滾", "球往右彈", "假裝把球丟出去"];
const startBall = /^(?:白球|小球|玩球|再一局|丟球|再來一球)$/;
function chase(t, state, n) {
  if (!state.ball) return quick(text("你手上那顆呢？"), [["再拿一顆", "玩球"]]);
  delete state.ball;
  state.rounds = (state.rounds || 0) + 1;
  const fake = t === throws[2];
  const again = state.lastThrow === t;
  const caught = again || (n + state.rounds + throws.indexOf(t)) % 3 !== 0;
  state.lastThrow = t;
  if (caught) state.wins = (state.wins || 0) + 1;
  state.activity = fake ? "盯著你的手" : caught ? "抱著小球" : "在等你再丟一次";
  const answer = fake
    ? caught
      ? again
        ? "還在你手裡啊。"
        : "（沒跑，伸爪碰了碰你的拳頭。）"
      : "（跑出兩步，又折回來看你的手。）"
    : caught
      ? choose(
          ["有看到嗎？一下就抓到了。", "（兩隻前腳把球夾得緊緊的，抬頭看你。）", "這顆我有接到喔。"],
          state.rounds,
        )
      : choose(
          ["欸，剛剛有碰到一點點。\n再一次。", "（往旁邊挪了半步，重新趴低。）", "剛剛那顆好快。再丟一次。"],
          state.rounds,
        );
  return quick(text(answer), [["再一局"], ["看戰績", "小雲狀態"], ["休息", "陪我一下"]]);
}

function play(t, state, n) {
  if (throws.includes(t)) return chase(t, state, n);
  if (/^(?:找小[雲昀]|開門)$/.test(t)) {
    state.activity = "在窗邊玩筆";
    return menu();
  }
  if (responses.has(t)) {
    state.activity = t === "接住筆" ? "在桌邊盯著筆" : "在" + (state.scene || "沙發旁");
    return quick(text(responses.get(t)), [["再翻翻", "小雲的秘密"], ["玩球"]]);
  }
  if (
    /^(?:紙箱|和小雲說話|小[雲昀]的秘密(?:\/新發現)?|__XIAOYUN_REQUEST_SECRET__|新發現)[ ✨！!。]*$/.test(t)
  ) {
    const [title, info, a, b, c, d] = t.startsWith("紙箱") ? findings[2] : choose(findings, state.page);
    state.page = (state.page || 0) + 1;
    state.scene = title;
    state.activity = "在" + title;
    return card("被你發現了", title, info, [
      [a, b],
      [c, d],
    ]);
  }
  if (startBall.test(t)) {
    state.ball = true;
    state.activity = "趴低盯著小球";
    return quick(text(choose(["這裡。", "（往後挪了半步，眼睛一直盯著球。）", "好了，丟。"], state.rounds)), [
      ["貼地滾", throws[0]],
      ["往右彈", throws[1]],
      ["假裝丟", throws[2]],
    ]);
  }
  if (/^(?:餵小[雲昀](?:點心)?|點心|__XIAOYUN_FEED_ME_NOW__)[ 🐟🍖！!。]*$/u.test(t)) {
    state.activity = "坐在碗旁邊";
    return card("點心", "你拿什麼？", "（還沒拆開，鬍鬚已經碰到袋子了。）", [
      ["小魚乾", "給你小魚乾"],
      ["雞肉", "給你雞肉"],
      ["這次摸摸就好", "摸摸"],
    ]);
  }
  if (/^(給你小魚乾|給你雞肉)$/.test(t)) {
    const recent = state.fed && n - state.fed < 600000;
    if (!recent) state.fed = n;
    state.activity = recent ? "坐在碗旁邊洗臉" : "低頭撿碗邊的碎屑";
    return quick(
      text(
        recent
          ? "這塊先留一下。"
          : t.endsWith("雞肉")
            ? "（先撿掉在碗外面的那一小塊。）"
            : "（咬到一半，抬頭看了一下你的手。）",
      ),
      [
        ["聽呼嚕", "呼嚕"],
        ["看小雲", "小雲狀態"],
      ],
    );
  }
}

export function catReply(t, state, n, iso, hour, birth) {
  if (/^(?:你|小[雲昀]|阿雲)?(?:幾歲|多大了)(?:了|啊|呀)?[？?。！!]*$/.test(t)) {
    const { age } = birthday(iso, birth);
    return [text(age === "年輕成貓" ? "我已經是大貓了。" : age + "。")];
  }
  if (/^(?:小[雲昀]狀態|看戰績)(?:喵)?[？?。！!]*$/u.test(t.replace(/ฅ.*ฅ$/u, "")))
    return [
      card(
        "小雲　 /　 " + birthday(iso, birth).age,
        state.activity || (hour < 7 ? "在被子裡" : "在窗邊"),
        state.rounds ? "玩了 " + state.rounds + " 局，贏了 " + (state.wins || 0) + " 次。" : "今天想玩什麼？",
        [
          ["玩一局", "玩球"],
          ["餵點心", "餵小雲"],
          ["今天的新發現", "小雲的秘密"],
        ],
      ),
    ];
  const command = t.replace(/^(數|藏)白球$/, "$1小球").replace(/[！!。]+$/gu, "");
  const message = play(command, state, n);
  if (
    state.ball &&
    !startBall.test(command) &&
    (message || /^(?:摸摸|陪我一下|休息|先?不玩|先?不要玩|先?停)/.test(command))
  ) {
    delete state.ball;
    if (!message) delete state.activity;
  }
  if (!message) return null;
  state.playUntil = n + 15 * 60 * 1000;
  remember(state, t, message.text || message.altText, state.playUntil, "play", n);
  return [message];
}
