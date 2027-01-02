import { dateInTaipei } from "./calendar.mjs";
import { remember } from "./character.mjs";
import { retryKey } from "./delivery.mjs";
import { charge, prepareAI } from "./limits.mjs";
import { lineApi, pushAllowance, validUid } from "./line-api.mjs";
import { quick, text } from "./messages.mjs";
import { filler } from "./offline.mjs";
import { cityKey, loadPref } from "./preferences.mjs";
import { utterance, forgetRequest } from "./speech.mjs";
import { sign, unseal } from "./vault.mjs";
import { headlines, opener } from "./voice.mjs";

const day = 86400000;
// Reserve the final 20 minutes for the next clock tick.
export const nextTime = (now, random = Math.random) => now + day + Math.floor(random() * (day - 1200000));

// Pin the consent to one owner. A new roster must never inherit it.
// Positive = scheduled, null = claimed, zero = wait for input, -1 = opted out.
function plan(db, tag, now) {
  const row = db("SELECT tag,due,recent FROM visits WHERE id=1")[0];
  if (row) return row.tag === tag ? row : undefined;
  return db("INSERT INTO visits(id,tag,due) VALUES(1,?,?) RETURNING due,recent", tag, nextTime(now))[0];
}

export function onContact(db, tag, now, event) {
  const row = plan(db, tag, now);
  if (!row) return;
  const reset = event.type !== "message" || forgetRequest(utterance(event.message?.text));
  const update = (due) => db("UPDATE visits SET due=? WHERE tag=?", due, tag);
  if (event.type === "unfollow") update(-1);
  else if (row.due !== -1) update(reset ? 0 : nextTime(now));
  return (paused) => update(paused ? -1 : nextTime(now));
}

const subjects = [
  "小白球的彈法，想換個位置試試",
  "桌邊那支會滾的筆",
  "窗外剛停下來的小鳥",
  "一個開口大小很微妙的紙箱",
  "想挨著他窩一下，得先挑好位置",
  "剛睡醒在找一件有他味道的東西",
  "最喜歡吃的那一小口該分給誰",
  "發現自己的影子會跟著走",
  "紙袋的聲音和藏身的好地方",
  "一隻老是停在碰不到的地方的小飛蟲",
];

async function sport(person, now, fetcher) {
  if (!/^[\p{L}·]{2,18}$/u.test(person || "")) return;
  const list = await headlines('"' + person + '" when:2d', fetcher).catch(() => []);
  return list
    .filter(
      ({ time, source, title }) =>
        time <= now &&
        time > now - 2 * day &&
        /^(?:www\.cna\.com\.tw|sports\.ltn\.com\.tw|udn\.com|sports\.ettoday\.net|tsna\.com|www\.nownews\.com|worldtabletennis\.com)$/.test(
          source,
        ) &&
        title.includes(person) &&
        /桌球|乒乓|WTT|賽事|單打|雙打|男單|混雙|世界排名|亞洲盃/i.test(title) &&
        title.length <= 110 &&
        !/[<>\r\n]|https?:|廣告|下注|博彩|緋聞|爆料|戀情|私生活|獎金|收入/.test(title),
    )
    .sort((a, b) => b.time - a.time)[0];
}

async function compose(env, now, recent, { fetch: fetcher, random = Math.random }) {
  const article =
    !recent.includes("news") && random() < 0.35
      ? await sport(env.OWNER_PERSON?.trim(), now.valueOf(), fetcher)
      : null;
  const options = subjects.filter((s) => !recent.includes(s));
  const topic = article ? "news" : options[Math.floor(random() * options.length)];
  const scene = article
    ? "你看到關於桌球的新聞，想拉他一起看。只說貓在意的事，別說人名、賽況、結果或假裝看過畫面。"
    : topic;
  const line = await opener(env, now, scene);
  if (
    !line ||
    line.length > 70 ||
    filler(line) ||
    /https?:|好久|怎麼不理|都不找|回我|在嗎|主人|新聞標題|\d[比：:]\d|[<>]/.test(line)
  )
    return;
  let message = text(line);
  if (article) {
    message = quick(text(line + "\n\n" + article.date.slice(5).replace("-", "/") + "　" + article.title), [
      ["看原文", { type: "uri", uri: article.url }],
    ]);
  }
  return { topic, line, message };
}

function recipient(db) {
  const row = db(
    "SELECT tag,sealed FROM delivery WHERE slot='owner' AND mode='daily' AND sealed IS NOT NULL",
  )[0];
  if (row && !loadPref(db, row.tag).paused) return row;
}

export async function visit(db, env, io = { fetch }, now = new Date()) {
  if (env.OWNER_VISITS !== "on" || env.CHAT_ROSTER !== "on" || env.FREE_AI !== "on" || !env.AI) return;
  const row = recipient(db);
  if (!row) return;
  const { tag, sealed } = row;
  const time = now.valueOf(),
    date = dateInTaipei(now);
  const pending = plan(db, tag, time);
  if (!(pending?.due > 0 && time >= pending.due)) return;
  // Claim before any await. Don't keep trying an unanswered visit, even on an ambiguous network error.
  db("UPDATE visits SET due=NULL WHERE tag=?", tag);
  const month = "visits:" + date.slice(0, 7);
  if (time - pending.due > day || db("SELECT 1 FROM meter WHERE id=? AND amount>=8", month).length) return;
  const uid = await unseal(env.DELIVERY_SEAL, tag, sealed);
  if (
    !validUid(uid) ||
    (env.YOUR_LINE_USER_ID && env.YOUR_LINE_USER_ID !== uid) ||
    (await cityKey(env.MORNING_KEY, uid)) !== tag ||
    io.busy?.(uid)
  )
    return;
  const id = await sign(env.LINE_CHANNEL_SECRET, "user:" + uid);
  const cfg = prepareAI(env, { now }, db, id, false);
  if (cfg.FREE_AI !== "on") return;
  const remaining = await pushAllowance(env, io.fetch);
  // Give both weather recipients priority for the rest of this month.
  if (remaining <= (32 - Number(date.slice(-2))) * 2) return;
  const recent = JSON.parse(pending.recent);
  const draft = await compose(cfg, now, recent, io);
  if (!draft) return;
  const key = await retryKey("visit-" + pending.due);
  const seen = "opener:" + (await sign(env.LINE_CHANNEL_SECRET, draft.line.replace(/[\s\p{P}]/gu, "")));
  const unchanged = () =>
    !io.busy?.(uid) &&
    recipient(db)?.tag === tag &&
    db("SELECT 1 FROM visits WHERE tag=? AND due IS NULL", tag).length;
  if (!unchanged() || !charge(db, seen, 1, 1, time + 32 * day) || !charge(db, month, 1, 8, time + 32 * day))
    return;
  const hour = (now.getUTCHours() + 8) % 24;
  const ack = await lineApi(
    env,
    io.fetch,
    "message/push",
    {
      to: uid,
      messages: [draft.message],
      notificationDisabled: hour >= 23 || hour < 7,
    },
    key,
  );
  if (!ack?.sentMessages?.[0]?.id && !ack?.duplicate) throw Error("no LINE receipt");
  db("UPDATE visits SET recent=? WHERE tag=?", JSON.stringify([...recent, draft.topic].slice(-3)), tag);
  if (!unchanged()) return;
  db("UPDATE visits SET due=0 WHERE tag=?", tag);
  const state = {};
  remember(state, "", draft.message.text, time + day, "visit", time);
  db("INSERT OR REPLACE INTO sessions VALUES(?,?,?)", id, JSON.stringify(state), time + day);
}
