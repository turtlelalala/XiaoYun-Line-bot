import { dateInTaipei, calendarReply } from "./calendar.mjs";
import { weatherReply } from "./weather.mjs";
import { utterance, confirmSpoken, pauseRequest, visitRequest, forgetRequest } from "./speech.mjs";
import { quick, text } from "./messages.mjs";
import { catReply, menu, help } from "./cat.mjs";
import { clarify, introduction, recentTurns, remember } from "./character.mjs";
import { bubbles, stickerText } from "./reactions.mjs";
import { localAnswer, stuck, unavailable } from "./offline.mjs";
import { mediaReply } from "./media.mjs";
import { generate, queryOnly, wantsSearch } from "./voice.mjs";

export async function respond(event, state, env, io) {
  const now = io.now || new Date(),
    iso = dateInTaipei(now),
    hour = (now.getUTCHours() + 8) % 24;
  const msg = event.message || {};
  if (event.type === "follow") return [menu()];
  if (event.type !== "message") return [];
  const voice = msg.type === "audio";
  const sticker = msg.type === "sticker";
  const t = sticker ? stickerText(msg) : utterance(voice ? await io.listen?.(msg.id) : msg.text, voice);
  const identity = introduction(t);
  if (identity) return [text(identity)];
  if (voice) {
    if (io.limit === "daily") return [text("聽語音的免費額度暫時受限。先打字給我好嗎？")];
    if (io.limit === "chat") return [text("今天聽語音和聊天的次數用完了，過午夜可以再傳。")];
    if (!t) return [text("這段沒聽清楚。可以打字給我嗎？")];
    const action = confirmSpoken(t);
    if (action) {
      const [command, label] = action;
      return [
        quick(text("我聽到「" + command + "」。按下面才會執行，聽錯的話可以直接重說。"), [[label, command]]),
      ];
    }
  }
  if (forgetRequest(t)) {
    for (const key of Object.keys(state)) delete state[key];
    return [text("剛剛聊天和玩的紀錄都清掉了。")];
  }
  state.count = (state.count || 0) + 1;
  const n = now.valueOf();
  if (!(state.playUntil > n)) {
    for (const key of ["playUntil", "activity", "ball", "scene", "lastThrow"]) delete state[key];
  }
  if (state.turns) state.turns = state.turns.filter(([, , until]) => !until || until > n);
  const prior = state.forecast;
  delete state.forecast;
  const fromMorning = io.morningToday && state.morningSeen !== iso;
  if (fromMorning) state.morningSeen = iso;
  const visits = msg.type === "text" ? visitRequest(t) : null;
  if (visits !== null) {
    if (!io.pauseVisits) return [text("這裡沒有開啟主動聊天。")];
    io.pauseVisits(visits);
    return [
      text(
        visits
          ? "主動聊天暫停了，早報設定照舊。"
          : io.hasDigest
            ? "好，偶爾換我來找你。"
            : "記住了。恢復早報後才會主動找你。",
      ),
    ];
  }
  const paused = pauseRequest(t);
  if (paused !== null) {
    if (!io.pause) return [text("這裡不能改早報設定。")];
    await io.pause(paused);
    return [
      text(paused ? "早報暫停了。要再收就說「恢復早報」。" : "已解除暫停。早報只會送給原先確認的收件人。"),
    ];
  }
  if (/^(?:功能|選單|menu|help|\/help|怎麼玩)$/i.test(t)) return [help()];
  const reply =
    (await weatherReply(msg, t, state, io, iso, n, prior, fromMorning)) ||
    calendarReply(t, iso, env) ||
    catReply(t, state, n, iso, hour, env.CAT_BIRTHDAY) ||
    (await mediaReply(msg, t, state, env, io));
  if (reply) return reply;
  if (!t) return [help()];
  const search = wantsSearch(t);
  const query = search ? queryOnly(t) : t;
  if (!query) return [text("給我幾個公開的關鍵字就好。帳號和電話不用貼。")];
  const generated = await generate({ t: query, iso, hour, state, search, env, io });
  if (search) return [text(generated)];
  const spoken = clarify(io.person, t, generated);
  const recent = recentTurns(state, n);
  const answer = stuck(t, spoken, recent) ? localAnswer(t, recent) : spoken;
  if (!state.ball) delete state.activity;
  if (!answer) {
    const notice = unavailable(io.limit, !!generated, io.noHold);
    // Keep trying each new turn, but do not echo the same outage into the chat.
    if (state.noticeUntil > n && state.turns?.at(-1)?.[1] === notice.text) return [];
    if (io.limit || env.FREE_AI === "on") state.noticeUntil = n + (io.limit ? 120000 : 30000);
    remember(state, t, notice.text, null, "notice", n);
    return [notice];
  }
  delete state.noticeUntil;
  remember(state, t, answer, null, voice ? "audio" : sticker ? "sticker" : "text", n);
  return bubbles(t, answer, state, io);
}
