import { birthday } from "./calendar.mjs";
import { card, quick, text } from "./messages.mjs";
export const choose = (choices, n) => choices[((n % choices.length) + choices.length) % choices.length];
export const menu = () =>
  card("小雲   /   窗邊值班中", "你回來啦。", "我剛剛什麼都沒碰。\n（筆還在往桌邊滾。）", [
    ["把筆接住", "接住筆"],
    ["今天帶傘嗎", "我的天氣"],
    ["看行事曆", "台大行事曆"],
    ["聽聽看", "叫一聲"],
  ]);
export const help = () =>
  quick(
    text(
      "打「查一下＋關鍵字」可以找資料。「台大行事曆」「明天天氣」直接查日期和預報。「更換城市」設定自己的預報地點。「暫停早報」關閉推播。\n\n想找我玩就說「白球」「紙箱」「餵小雲」「小雲的秘密」或「叫一聲」。\n\n我只接續最近幾輪。打「忘掉剛才」可以清掉對話和遊戲。",
    ),
    [
      ["找小雲", "小雲狀態"],
      ["找白球", "白球"],
      ["翻紙箱", "紙箱"],
      ["聽呼嚕", "呼嚕"],
    ],
  );
const findings = [
  ["窗簾後面", "一截尾巴伸了出來，剛好壓在你拖鞋上。", "拉拖鞋", "動了一下拖鞋", "蹲下來", "蹲下來看"],
  ["沙發底下", "掉進去三顆白球。我撈出來四顆。", "數給我看", "數白球", "把多的藏起來", "藏白球"],
  ["小紙箱", "（前腳跟臉進去了。後面半隻還站在地上。）", "換個大的", "拿大紙箱", "先別笑", "偷笑"],
];
function play(t, state, n) {
  if (/^(接住筆|動了一下拖鞋|蹲下來看|數白球|藏白球|拿大紙箱|偷笑)$/.test(t)) {
    const replies = {
      接住筆: "（等你把筆放回去，伸出一根爪尖。）",
      動了一下拖鞋: "借我一下。你出門要兩隻嗎？",
      蹲下來看: "（窗簾被頂開一條縫，留給你半邊。）",
      數白球: "一、二、三。\n（左腳底下那顆沒算。）",
      藏白球: "（眼睛跟著你的手。尾巴尖跟著另一隻。）",
      拿大紙箱: "（坐進新箱子，把原來那個抱在懷裡。）",
      偷笑: "……你看，蓋起來就剛好。\n（把一隻耳朵壓平。）",
    };
    state.activity = t === "接住筆" ? "在桌邊盯著筆" : "在" + (state.scene || "沙發旁");
    return [
      quick(text(replies[t]), [
        ["再翻翻", "小雲的秘密"],
        ["玩球", "白球"],
      ]),
    ];
  }
  if (/^(紙箱|和小雲說話|小雲的秘密|小昀的秘密|__XIAOYUN_REQUEST_SECRET__|新發現)/.test(t)) {
    const [title, info, a, b, c, d] = t === "紙箱" ? findings[2] : choose(findings, state.page || 0);
    state.page = (state.page || 0) + 1;
    state.scene = title;
    state.activity = "在" + title;
    return [
      card("被你發現了", title, info, [
        [a, b],
        [c, d],
      ]),
    ];
  }
  if (/^(白球|玩球|再一局|丟球|再來一球)$/.test(t)) {
    state.ball = true;
    state.activity = "趴低盯著白球";
    return [
      quick(
        text(
          choose(
            ["球放這。這次不准慢慢滾。", "（退到地磚後面，左爪抬了一點。）", "你上次那招，再一次。"],
            state.rounds || 0,
          ),
        ),
        [
          ["貼地滾", "球往左滾"],
          ["往右彈", "球往右彈"],
          ["假裝丟", "假裝把球丟出去"],
        ],
      ),
    ];
  }
  if (["球往左滾", "球往右彈", "假裝把球丟出去"].includes(t)) {
    if (!state.ball) return [quick(text("你手上那顆呢？"), [["再拿一顆", "白球"]])];
    state.ball = false;
    state.rounds = (state.rounds || 0) + 1;
    const fake = t.startsWith("假裝"),
      caught = (n + state.rounds + (t === "球往右彈" ? 1 : 0)) % 3 !== 0;
    if (caught) state.wins = (state.wins || 0) + 1;
    const answer = fake
      ? caught
        ? "（沒追。轉過來把爪子搭在你握拳的手上。）"
        : "（衝到一半，假裝只是要去喝水。）"
      : caught
        ? choose(
            [
              "（白球停在左爪下。）你剛剛有認真嗎？",
              "（一撥，球又準準回到你腳邊。）",
              "（把白球叼回起點。這次坐得更遠了。）",
            ],
            n,
          )
        : "（看著球從兩隻腳中間滾走。）\n地板歪的。";
    state.activity = caught ? "守著剛贏來的白球" : "在等你再丟一次";
    return [quick(text(answer), [["再一局"], ["看戰績", "小雲狀態"], ["休息", "陪我一下"]])];
  }
  if (/^(餵小[雲昀]|點心|__XIAOYUN_FEED_ME_NOW__)/.test(t)) {
    return [
      card("碗已經推過來了", "你手上有什麼？", "（鼻子湊近袋子。還沒拆，我知道。）", [
        ["小魚乾", "給你小魚乾"],
        ["雞肉", "給你雞肉"],
        ["這次摸摸就好", "摸摸"],
      ]),
    ];
  }
  if (/^(給你小魚乾|給你雞肉)$/.test(t)) {
    const recent = state.fed && n - state.fed < 600000;
    if (!recent) state.fed = n;
    state.activity = recent ? "坐在碗旁邊洗臉" : "低頭撿碗邊的碎屑";
    return [
      quick(
        text(
          recent
            ? "（把碗轉了半圈，又推回去。）留一下。"
            : t.endsWith("雞肉")
              ? "你剛剛掉了一小塊。\n（地上已經很乾淨。）"
              : "（背過身喀一聲。回頭看你手上還有沒有。）",
        ),
        [
          ["聽呼嚕", "呼嚕"],
          ["看小雲", "小雲狀態"],
        ],
      ),
    ];
  }
  return null;
}
const reactions = [
  [
    /在幹嘛|在做什麼|在幹什麼|幹嘛呢/,
    ["（窗簾後面探出一顆頭。）嗯？", "在等那隻鳥犯第二次錯。", "（兩隻前爪夾住一支筆。）借一下。"],
  ],
  [
    /累|難過|好煩|不開心|想哭|壓力|沒力氣/,
    ["（跳上椅子，把尾巴搭過來。）", "你躺裡面一點。我也要。", "（把球推開，在你手邊趴下。）"],
  ],
  [/抱|摸|想你|愛你/, ["（下巴擱上來。）這邊。", "手先借我。", "（才走兩步，又折回來靠著你。）"]],
  [/晚安|睡覺/, ["好。腳留個位置。", "（踩了兩下被角，把自己收成一團。）"]],
  [/早安|嗨|哈囉/, ["（慢慢眨了一下眼。）", "你醒了。那這個可以開了嗎？（看著窗簾。）"]],
  [/考試|讀書|期末/, ["我壓這邊，你翻那邊。", "（把爪子從那一行挪開一公分。）"]],
];
export function fallback(t, state, hour) {
  const pick = (choices) => choose(choices, state.count || 0);
  for (const [pattern, choices] of reactions) if (pattern.test(t)) return pick(choices);
  if (state.activity)
    return pick(["（" + state.activity + "，耳朵朝你轉了一下。）", "（挪了挪，留出你手邊的位置。）"]);
  if (hour >= 22 || hour < 6) return pick(["（睡到一半，尾巴尖回你一下。）", "我有聽到。眼睛先不開。"]);
  return pick([
    "（放下剛咬住的紙角，看過來。）",
    "（坐到你旁邊，把手背蹭了一下。）",
    "（回頭看了你一眼。等你說完。）",
  ]);
}

export function catReply(t, state, n, iso, hour, birth) {
  if (/^(?:找小雲|開門|小雲|小昀|阿雲)$/.test(t)) return [menu()];
  if (
    /^(?:你|小[雲昀]|阿雲)(?:的?毛色|的?花色|長什麼樣|(?:是|是不是|到底是)(?:一隻)?(?:什麼顏色|什麼貓|什麼花色|黑貓|白貓|賓士貓|黑白貓|黑白賓士貓))/.test(
      t,
    )
  )
    return [text("我是黑白賓士貓。背是黑的，胸口跟腳是白的。嘴角那一小點也是黑的。")];
  if (/^(?:小[雲昀]狀態|看戰績|你幾歲|幾歲了)/.test(t)) {
    const age = birthday(iso, birth).age;
    return [
      card(
        "小雲　 /　 " + age,
        state.activity || (hour < 7 ? "在被子裡" : "窗台巡邏中"),
        "白球接住 " +
          (state.wins || 0) +
          " 次，玩了 " +
          (state.rounds || 0) +
          " 局。\n" +
          (state.rounds ? "我的爪子還沒累。" : "球在你腳邊。"),
        [
          ["玩一局", "白球"],
          ["餵點心", "餵小雲"],
          ["今天的新發現", "小雲的秘密"],
        ],
      ),
    ];
  }
  if (/^(?:我回來了|我回來啦|到家了|我到家了|回來了)[！!。～]*$/.test(t)) {
    const last = state.activity;
    state.activity = "跟到門口";
    return [
      quick(
        text(
          state.rounds
            ? "（聽見鑰匙聲，叼著白球跑到門邊。）還欠我一局。"
            : last?.includes("紙箱")
              ? "（箱子往門口移了半公尺。）\n我沒出來。"
              : "（在你脫完鞋以前，先在腳背上坐好。）",
        ),
        [["摸摸"], ["陪我一下"], ["玩球", "白球"]],
      ),
    ];
  }
  if (/^(?:摸摸|摸頭|呼嚕一下)$/.test(t)) {
    state.activity = "把下巴擱在手上";
    return [
      text(
        choose(
          [
            "（額頭頂上來，把手往左邊推。）這邊。",
            "嗯。\n（你一停，頭又鑽回掌心。）",
            "（後腳踩了兩下，整隻慢慢歪過來。）",
          ],
          state.count,
        ),
      ),
    ];
  }
  if (/^陪我一下[。！!]*$/.test(t)) {
    state.activity = "趴在椅子旁";
    return [
      quick(
        text(
          choose(
            [
              "（把白球往沙發底下撥。挨著你坐下來。）",
              "（爪子搭在你的手背上，沒有收回去。）",
              "（在旁邊躺下。你一動，尾巴就敲敲你。）",
            ],
            state.count,
          ),
        ),
        [
          ["靠近一點", "摸摸"],
          ["聽呼嚕", "呼嚕"],
        ],
      ),
    ];
  }
  return play(t, state, n);
}
