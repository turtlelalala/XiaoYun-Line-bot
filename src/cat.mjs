import {
  birthday,
  calendarText,
  upcomingTerm,
  dateInTaipei,
  day,
  describeWeather,
  weatherUrl,
  shift,
  NTU,
} from "./calendar.mjs";
import { utterance, confirmSpoken } from "./speech.mjs";
import { weatherRequest } from "./places.mjs";
import { generate, queryOnly, wantsSearch } from "./voice.mjs";

export const text = (s) => ({ type: "text", text: String(s).trim().slice(0, 4900) });
const choose = (choices, n) => choices[((n % choices.length) + choices.length) % choices.length];
export const sounds = {
  greeting_trill: 1274,
  questioning_meow_upward: 849,
  content_purr_soft: 4500,
  annoyed_cat_meow: 1012,
  sleepy_yawn: 603,
  excited_meow_purr: 8998,
  affectionate_rub_purr: 808,
  food_demanding_call: 5205,
};
const quick = (msg, options) => ({
  ...msg,
  quickReply: {
    items: options.map(([label, command]) => ({
      type: "action",
      action: { type: "message", label, text: command || label },
    })),
  },
});
const button = (label, command) => ({
  type: "button",
  style: "secondary",
  height: "sm",
  action: { type: "message", label, text: command || label },
});
const line = (content, opts = {}) => ({
  type: "text",
  text: content,
  wrap: true,
  size: "sm",
  color: "#33453F",
  ...opts,
});
function card(kicker, title, info, choices = [], url) {
  const footer = choices.map(([name, action]) => button(name, action));
  if (url)
    footer.push({
      type: "button",
      height: "sm",
      style: "link",
      color: "#23644D",
      action: { type: "uri", label: url[0], uri: url[1] },
    });
  return {
    type: "flex",
    altText: (title + "　" + info).slice(0, 380),
    contents: {
      type: "bubble",
      size: "kilo",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        backgroundColor: "#F4F6EB",
        paddingAll: "20px",
        contents: [
          line(kicker, { size: "xs", color: "#487361", weight: "bold" }),
          line(title, { size: "xl", weight: "bold", color: "#122C23" }),
          line(info),
        ],
      },
      ...(footer.length
        ? { footer: { type: "box", layout: "vertical", spacing: "sm", contents: footer } }
        : {}),
    },
  };
}
const menu = () =>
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
      ["照片", "貓照片"],
    ],
  );
export async function forecast(iso, io, city = "台北") {
  const response = await io.fetch(weatherUrl(city), {
    signal: AbortSignal.timeout(5000),
    cf: { cacheTtl: 900, cacheEverything: true },
  });
  if (!response.ok) throw Error("weather");
  return describeWeather(await response.json(), iso, city);
}
export async function weatherCard(iso, io, city = "台北", clothes = false) {
  try {
    const w = await forecast(iso, io, city);
    const aside = clothes
      ? w.min <= 15
        ? "早晚會涼。厚一點的外套拿著。"
        : w.min <= 21
          ? "薄外套放包包，熱了可以脫。"
          : "先穿透氣一點的。外套可以留給冷氣房。"
      : w.rain >= 60
        ? "你拿傘。我顧你剛剛坐暖的那個位子。"
        : w.rain >= 30
          ? "折傘放外袋。裡面我要坐。"
          : "窗邊有空。趁我還沒躺平。";
    return card(
      "窗邊氣象台　 /　 Open-Meteo",
      w.summary,
      w.forecast + (w.byTime ? "\n" + w.byTime : "") + "\n\n" + aside,
      [
        ["換看行事曆", "台大行事曆"],
        ["更換城市", "更換城市"],
      ],
      ["預報來源", "https://open-meteo.com/"],
    );
  } catch {
    return text(
      city +
        "的預報剛剛沒拿到。" +
        (city === "台北" ? "先看氣象署的。" : "") +
        "\n" +
        (city === "台北"
          ? "https://www.cwa.gov.tw/V8/C/W/County/County.html?CID=63"
          : "https://open-meteo.com/"),
    );
  }
}
function audio(name, env) {
  if (!env.AUDIO_BASE_URL?.startsWith("https://")) return text("（鼻子靠太近，麥克風只錄到一聲噗。）");
  return {
    type: "audio",
    originalContentUrl: env.AUDIO_BASE_URL.replace(/\/$/, "") + "/static/audio/meows/" + name + ".m4a",
    duration: sounds[name],
  };
}
async function picture(env, io, idx) {
  try {
    if (env.PEXELS_API_KEY) {
      const r = await io.fetch(
        "https://api.pexels.com/v1/search?query=tuxedo%20cat&orientation=portrait&per_page=25",
        { headers: { Authorization: env.PEXELS_API_KEY }, signal: AbortSignal.timeout(4400) },
      );
      if (r.ok) {
        const photos = (await r.json()).photos || [];
        const p = choose(photos, idx);
        if (
          p?.src?.large?.startsWith("https://images.pexels.com/") &&
          p.src.medium?.startsWith("https://images.pexels.com/") &&
          p.url?.startsWith("https://www.pexels.com/")
        ) {
          return [
            { type: "image", originalContentUrl: p.src.large, previewImageUrl: p.src.medium },
            text("有穿一樣的衣服。不是我。\n📷 " + p.photographer + " / Pexels\n" + p.url),
          ];
        }
      }
    }
  } catch {
    /* Do not log request headers or URLs. */
  }
  const [path, credit, caption] = choose(
    [
      ["9/98/Scooter_Tuxedo.jpg", "LuckyJQ9 · Public domain", "這位連領巾都熨好了。"],
      [
        "6/6f/Cat_Tuxedo.jpg",
        "Oogreenworld · CC BY-SA 3.0\nhttps://creativecommons.org/licenses/by-sa/3.0/",
        "（把臉湊到旁邊。）你再看一次。",
      ],
      [
        "a/ad/Tuxedo_cat.jpg",
        "Orbiture · CC BY-SA 4.0\nhttps://creativecommons.org/licenses/by-sa/4.0/",
        "跟我穿一樣。沒跟我說。",
      ],
    ],
    idx,
  );
  const url = "https://upload.wikimedia.org/wikipedia/commons/" + path;
  return [
    { type: "image", originalContentUrl: url, previewImageUrl: url },
    quick(
      text(
        caption + "\n\n📷 " + credit + "\nhttps://commons.wikimedia.org/wiki/File:" + path.split("/").at(-1),
      ),
      [
        ["再一張", "貓照片"],
        ["找小雲", "小雲"],
      ],
    ),
  ];
}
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
    const recent = n - (state.fed || 0) < 600000;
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
export function fallback(t, state, hour) {
  const lines = /在幹嘛|在做什麼|在幹什麼|幹嘛呢/.test(t)
    ? ["（把頭從窗簾裡探出來。）你剛剛有叫我？", "在等那隻鳥犯第二次錯。", "（兩隻前爪夾住一支筆。）借一下。"]
    : /累|難過|好煩|不開心|想哭|壓力|沒力氣/.test(t)
      ? ["（跳上旁邊的椅子，把尾巴搭過來。）", "你躺裡面一點。我也要。", "（把白球推開，在你手邊趴下。）"]
      : /抱|摸|想你|愛你/.test(t)
        ? ["（下巴擱上來。）這邊。", "手先借我。", "（才走兩步，又折回來靠著你。）"]
        : /晚安|睡覺/.test(t)
          ? ["好。腳留個位置。", "（踩了兩下被角，把自己收成一團。）"]
          : /早安|嗨|哈囉/.test(t)
            ? ["（慢慢眨了一下眼。）", "你醒了。那這個可以開了嗎？（看著窗簾。）"]
            : /考試|讀書|期末/.test(t)
              ? ["我壓這邊，你翻那邊。", "（把爪子從那一行挪開一公分。）"]
              : state.activity
                ? ["（" + state.activity + "，耳朵朝你轉了一下。）", "（挪了挪，留出你手邊的位置。）"]
                : hour >= 22 || hour < 6
                  ? ["（睡到一半，尾巴尖回你一下。）", "我有聽到。眼睛先不開。"]
                  : [
                      "（放下剛咬住的紙角，看過來。）",
                      "（坐到你旁邊，把手背蹭了一下。）",
                      "（回頭看了你一眼。等你說完。）",
                    ];
  return choose(lines, state.count || 0);
}
export async function respond(event, state, env, io) {
  const now = io.now || new Date(),
    iso = dateInTaipei(now),
    hour = (now.getUTCHours() + 8) % 24;
  const msg = event.message || {};
  if (event.type === "follow") return [menu()];
  if (event.type !== "message") return [];
  const voice = msg.type === "audio";
  const t = utterance(voice ? await io.listen?.(msg.id) : msg.text, voice);
  if (voice) {
    if (!t) return [text("這段沒聽清楚。可以打字給我嗎？")];
    const action = confirmSpoken(t, io.city);
    if (action) {
      const [command, label] = action;
      return [
        quick(text("我聽到「" + command + "」。按下面才會執行，聽錯的話可以直接重說。"), [[label, command]]),
      ];
    }
  }
  let extra = {};
  try {
    const data = JSON.parse(env.MY_HOLIDAYS || "{}");
    if (data && typeof data === "object") extra = data;
  } catch {}
  if (/^(?:忘掉剛才|清除記憶|\/forget)$/.test(t)) {
    for (const key of Object.keys(state)) delete state[key];
    return [text("剛剛聊天和玩的紀錄都清掉了。")];
  }
  state.count = (state.count || 0) + 1;
  const n = now.valueOf();
  if (/^(?:功能|選單|menu|help|\/help|怎麼玩)$/i.test(t)) return [help()];
  if (/^(?:找小雲|開門|小雲|小昀|阿雲)$/.test(t)) return [menu()];
  if (/^(?:小[雲昀]狀態|看戰績|你幾歲|幾歲了)/.test(t)) {
    const age = birthday(iso, env.CAT_BIRTHDAY).age;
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
  if (/^(?:暫停早報|取消早報|停止推播|恢復早報|繼續早報)$/.test(t)) {
    const paused = !/^(恢復|繼續)/.test(t);
    if (!io.pause) return [text("這裡不能改早報設定。")];
    io.pause(paused);
    return [
      text(paused ? "早報暫停了。要再收就說「恢復早報」。" : "已解除暫停。早報只會送給原先確認的收件人。"),
    ];
  }
  // A short weather follow-up belongs to this conversation and expires on topic change.
  const prior = state.forecast;
  delete state.forecast;
  const follow = t.replace(/[？?！!，。\s]/g, "");
  const shortQuestion =
    follow.length <= 24 &&
    (/^(?:那|所以|那麼)?(?:今天|明天|明早|早上|中午|下午|傍晚|晚上|下班|今早|今晚)(?:呢|咧|勒|如何|會冷嗎|會熱嗎|會濕嗎|會不會冷|會不會熱|會不會下雨)$/.test(
      follow,
    ) ||
      /^(?:那|所以)?(?:今天|明天|今晚)?(?:有|要|要不要|需不需要|需要|會不會|會|還要|幾點|什麼時候|要帶|帶|穿|多)*(?:穿外套|外套|冷|熱|下雨|雨停|停雨|下到幾點|帶傘|傘|穿什麼)(?:嗎|呢|咧|啊)?$/.test(
        follow,
      ));
  const recent = prior?.until > n;
  let forecastRequest = weatherRequest(msg, t, io);
  if (shortQuestion && (recent || io.morningToday) && !forecastRequest?.direct) {
    forecastRequest = {
      city: recent ? prior.city : io.city,
      tomorrow:
        /明天|明早/.test(follow) || (!/今天|今晚/.test(follow) && recent && prior.date === shift(iso, 1)),
    };
  }
  if (forecastRequest?.direct) return [forecastRequest.direct];
  if (forecastRequest) {
    const date = forecastRequest.tomorrow ? shift(iso, 1) : iso;
    state.forecast = { date, city: forecastRequest.city, until: n + 15 * 60 * 1000 };
    return [await weatherCard(date, io, forecastRequest.city, /外套|冷|熱|穿什麼/.test(follow))];
  }
  const term = !/[0-9]/.test(t) && upcomingTerm(iso, t);
  if (term)
    return [card("台大　 /　 行事曆", "學期日程", term, [["我的天氣", "我的天氣"]], ["看台大行事曆", NTU])];
  if (
    /行事曆|國定假日|期末考週|期中考週|哪天開學|何時開學|什麼時候開學/.test(t) ||
    (/放假|寒假|暑假|假期/.test(t) &&
      (/哪|何時|什麼時候|幾|時間|日期|今年|明年|嗎|？|[?0-9]|多久|查|還有|明天|今天/.test(t) ||
        t.length <= 3))
  ) {
    const date = t.match(/(?:^|[^\d])(?:(20\d\d)[年\/-])?(\d\d?)[月\/-](\d\d?)(?:日|號)?(?!\d)/);
    let target = shift(iso, t.includes("後天") ? 2 : t.includes("明天") ? 1 : 0);
    if (date) {
      const md = date[2].padStart(2, "0") + "-" + date[3].padStart(2, "0");
      const year =
        date[1] ||
        String(
          Number(iso.slice(0, 4)) +
            (t.includes("明年") || (!t.includes("今年") && md < iso.slice(5)) ? 1 : 0),
        );
      target = year + "-" + md;
    } else if (/開學/.test(t)) {
      for (let n = 0; n <= 210; n++) {
        const check = shift(iso, n);
        if (day(check).start.some((a) => a.includes("開始上課"))) {
          target = check;
          break;
        }
        if (n === 210) return [text("還沒收錄下一學期的開學日，這裡有台大最新的公告。\n" + NTU)];
      }
    }
    if (!Number.isFinite(Date.parse(target)) || shift(target, 0) !== target)
      return [text("這個日期我找不到。可以用 2027-02-06 這樣寫。")];
    return [
      card(
        "台大　 /　 台灣行事曆",
        "最近這幾天",
        calendarText(target, extra),
        [["我的天氣", "我的天氣"]],
        ["看台大行事曆", NTU],
      ),
    ];
  }
  if (/^(?:叫一聲|貓叫|呼嚕|聽呼嚕|再叫一次|喵一聲)$/.test(t))
    return [
      audio(
        t.includes("呼嚕")
          ? "content_purr_soft"
          : choose(
              ["greeting_trill", "questioning_meow_upward", "sleepy_yawn", "affectionate_rub_purr"],
              state.count,
            ),
        env,
      ),
    ];
  if (/^(?:貓照片|貓照|給我一張貓照|看貓|小雲照片)$/.test(t)) return picture(env, io, state.count);
  const played = play(t, state, n);
  if (played) return played;
  if (msg.type === "sticker") {
    return [
      choose(
        [
          audio("questioning_meow_upward", env),
          text("（把臉湊近看，又轉頭看你。）"),
          { type: "sticker", packageId: "11537", stickerId: "52002734" },
        ],
        state.count,
      ),
    ];
  }
  if (msg.type === "image") {
    const desc = await io.see?.(msg.id);
    if (desc) return [text(desc)];
    return [text("收到照片了。現在看不到裡面的東西，你跟我講一下？")];
  }
  if (!t) return [help()];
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
  const search = wantsSearch(t);
  const query = search ? queryOnly(t) : t;
  if (!query) return [text("給我幾個公開的關鍵字就好。帳號和電話不用貼。")];
  const answer =
    (await generate({ t: query, iso, hour, state, search, env, io })) || fallback(t, state, hour);
  if (!search) {
    state.turns = [...(state.turns || []), [t.slice(0, 320), answer.slice(0, 320)]].slice(-8);
    state.ball = false;
  }
  return [text(answer)];
}
