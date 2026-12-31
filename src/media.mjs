import { vocabulary } from "./speech.mjs";
import { dateInTaipei } from "./calendar.mjs";
import { asksToRead, generate, runAI, wantsSearch } from "./voice.mjs";
import { text } from "./messages.mjs";
import { seal, unseal } from "./vault.mjs";
import { remember } from "./character.mjs";
import { choose } from "./cat.mjs";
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
function audio(name, env) {
  if (!env.AUDIO_BASE_URL?.startsWith("https://")) return text("（鼻子靠太近，麥克風只錄到一聲噗。）");
  return {
    type: "audio",
    originalContentUrl: env.AUDIO_BASE_URL.replace(/\/$/, "") + "/static/audio/meows/" + name + ".m4a",
    duration: sounds[name],
  };
}
export async function mediaReply(msg, t, state, env, io) {
  if (/^(?:叫一聲|貓叫|呼嚕|呼嚕一下|聽呼嚕|再叫一次|喵一聲)$/.test(t))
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
  if (/^(?:小[昀雲]的?照片|看小[昀雲]|你的照片|給我看你的照片)$/.test(t))
    return [text("這裡還沒有我的照片。🐾")];
  if (/^(?:貓照片|貓照|給我一張貓照|看貓)$/.test(t))
    return [text("這裡可以看別人家的賓士貓。\nhttps://commons.wikimedia.org/wiki/Category:Tuxedo_cats")];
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
  const pointsToPhoto =
    /[這那]張(?:照|圖)|照片[裡上中]|圖[裡上中]|剛[才剛]?傳的(?:圖|照片)|[這那](?:位|個人).{0,8}(?:帥|漂亮|好看)/.test(
      t,
    );
  const visual =
    asksToRead(t) ||
    /照片|圖片|[這那]張|這是什麼|你覺得呢|看起來|看[清得見到]|顏色|穿[的什]|標籤|插圖|圖案|左邊|右邊|背景|[他她牠它]在(?:做|幹)/.test(
      t,
    ) ||
    /好不好看|帥不帥|美不美|漂不漂亮|可不可愛|(?:好看|漂亮|帥|美|可愛)[嗎嘛呢?？]|(?:哪一?|幾|另(?:外)?一)[個隻罐款包盒件杯顆種邊]|你選呢/.test(
      t,
    );
  const followUp =
    t && !wantsSearch(t) && (pointsToPhoto || (state.photo && (msg.quotedMessageId || visual)));
  if (followUp && !state.photo) return [text("把那張照片傳給我看一下？")];
  if (msg.type === "image" || followUp) {
    const answer = await io.see?.(msg, t);
    if (io.limit === "daily") return [text("看圖的免費額度用完了，台灣時間早上 8 點後可以再傳。")];
    if (io.limit === "chat") return [text("今天看圖和聊天的次數用完了，過午夜可以再傳。")];
    return [text(answer || "剛才那張我沒看清楚。再傳一次給我？")];
  }
  return null;
}
function base64(a) {
  if (a.toBase64) return a.toBase64();
  let s = "";
  for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
}
const maxBytes = 2400000;
async function dataUrl(res, kind) {
  const mime = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || "";
  const allowed = kind === "image" ? /^image\/(jpeg|png|webp)$/ : /^audio\/(aac|m4a|mp4|x-m4a|mpeg)$/;
  if (!res.body || !allowed.test(mime) || Number(res.headers.get("content-length")) > maxBytes) {
    await res.body?.cancel();
    return "";
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > maxBytes) return "";
    chunks.push(chunk);
  }
  if (!size) return "";
  const bytes = new Uint8Array(size);
  let i = 0;
  for (const c of chunks) {
    bytes.set(c, i);
    i += c.length;
  }
  return "data:" + mime + ";base64," + base64(bytes);
}
async function getMedia(id, kind, env, fetcher) {
  if (!/^\d{1,40}$/.test(id)) return "";
  const url = "https://api-data.line.me/v2/bot/message/" + id + "/content";
  const download = (path) =>
    fetcher(path, {
      headers: { Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN },
      signal: AbortSignal.timeout(3800),
      redirect: "manual",
    });
  const original = await download(url);
  if (original.status !== 200) return "";
  const src = await dataUrl(original, kind);
  if (src || kind !== "image") return src;
  const preview = await download(url + "/preview");
  return preview.status === 200 ? dataUrl(preview, kind) : "";
}
export function media(env, io, state, chatKey) {
  const freeAI = env.FREE_AI === "on" && env.AI;
  io.listen = async (id) => {
    if (!freeAI) return "";
    const src = await getMedia(id, "audio", env, io.fetch);
    if (!src) return "";
    const r = await runAI(env.AI, "@cf/openai/whisper-large-v3-turbo", {
      audio: src.split(",")[1],
      language: "zh",
      vad_filter: true,
      initial_prompt: vocabulary,
      condition_on_previous_text: false,
    });
    return r?.text?.trim()?.slice(0, 650) || "";
  };
  const now = io.now.valueOf();
  if (state.photo?.until <= now) delete state.photo;
  io.see = async (msg, question) => {
    const fresh = msg.type === "image";
    // Share the wait across LINE download, vision and chat, leaving time to deliver the reply.
    const deadline = Date.now() + 24000;
    // Keep an unreadable marker so a follow-up doesn't fall through to text-only generation.
    if (fresh) state.photo = { until: now + 5 * 60000 };
    if (!freeAI || (!fresh && !state.photo.ref)) return "";
    const context = "photo:" + chatKey + ":" + state.photo.until;
    try {
      const id = fresh ? msg.id : await unseal(env.DELIVERY_SEAL, context, state.photo.ref);
      if (!fresh && msg.quotedMessageId && msg.quotedMessageId !== id) return "";
      const photo = await getMedia(id, "image", env, io.fetch);
      if (!photo) return "";
      const t = fresh ? "" : question;
      const iso = dateInTaipei(io.now),
        hour = (io.now.getUTCHours() + 8) % 24;
      if (fresh && chatKey && env.DELIVERY_SEAL) state.photo.ref = await seal(env.DELIVERY_SEAL, context, id);
      const answer = await generate({ t, iso, hour, state, env, io, photo, deadline });
      if (!answer && state.photo.ref) return "剛才沒接上。再問我一次就好，不用再傳照片。";
      if (answer) remember(state, t || "（傳了一張照片）", answer, state.photo.until, "photo");
      return answer.slice(0, 500);
    } catch {
      return "";
    }
  };
}
