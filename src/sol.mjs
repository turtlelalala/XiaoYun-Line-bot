import { history, visibleText } from "./character.mjs";
import { stuck } from "./offline.mjs";
import { moods } from "./reactions.mjs";

const format = {
  type: "json_schema",
  name: "chat",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["lines", "sticker"],
    properties: {
      lines: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 2 },
      sticker: { type: "string", enum: moods },
    },
  },
};

// Upper-bound the text by UTF-8 size, allowing for message framing and one
// high-detail image. Charge all reported input at the 30-minute cache write
// rate ($2.50/M), including uncached input ($2/M), and output at $10/M.
const cost = (input, output) => Math.ceil(2.5 * input + 10 * output);
export async function sol({ t, state, io, env, instructions, photo, literal, deadline }) {
  if (
    !io.reserve ||
    !env.OPENAI_API_KEY ||
    env.OPENAI_MODE !== "sol-low" ||
    !(Date.parse(env.OPENAI_GRANT_UNTIL) > (io.now?.valueOf() ?? Date.now()))
  )
    return "";
  const input = literal ? [] : history(state, ["text", "photo", "play", "sticker", "visit"]);
  const content = t.slice(0, 900) || "（把照片傳給你）";
  input.push({ role: "user", content });
  const request = {
    model: "gpt-6.2-sol",
    reasoning: { effort: "low" },
    service_tier: "default",
    store: false,
    max_output_tokens: 384,
    text: { format },
    input,
    instructions:
      instructions +
      "\nlines 每項是一個 LINE 氣泡，一句能說完就停。sticker 預設 none。只配你自己此刻的反應。難過、拒絕、認真求助、讀字時不用貼圖。",
  };
  const ms = Math.min(10500, deadline - Date.now());
  if (!(ms > 0)) return "";
  // Fit a single request before spending a turn. Keep whole exchanges and the
  // full image hold. Shorten the reply only when the full allowance can't fit.
  const settle = io.reserve((available) => {
    const extra = 512 + (photo ? 6000 : 0);
    const encoder = new TextEncoder();
    while (input.length) {
      const bytes = encoder.encode(JSON.stringify(request)).length;
      const full = cost(bytes + extra, request.max_output_tokens);
      if (bytes <= 7000 && full <= available) return full;
      if (bytes <= 7000 && input.length <= 3 && !photo && cost(bytes + extra, 256) <= available) {
        request.max_output_tokens = 256;
        return cost(bytes + extra, 256);
      }
      if (input.length === 1) return;
      input.splice(0, input[0].role === "assistant" ? 1 : 2);
    }
  });
  if (!settle) {
    io.noHold = true;
    return "";
  }
  if (photo)
    input.at(-1).content = [
      { type: "input_text", text: content },
      { type: "input_image", image_url: photo, detail: "high" },
    ];
  try {
    const fetcher = io.fetch;
    const res = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.OPENAI_API_KEY },
      body: JSON.stringify(request),
      redirect: "manual",
      signal: AbortSignal.timeout(ms),
    });
    if (!res.ok) {
      if ([400, 401, 402, 403, 404, 429].includes(res.status)) io.cooldown?.();
      return "";
    }
    const data = await res.json();
    const { input_tokens: i, output_tokens: o } = data.usage || {};
    if (Number.isSafeInteger(i) && i > 0 && Number.isSafeInteger(o) && o > 0) settle(cost(i, o));
    if (data.status !== "completed" || !/^gpt-6\.2-sol(?:-|$)/.test(data.model)) return "";
    const reply = data.output?.find((m) => m.type === "message");
    const raw = reply?.content?.find((p) => p.type === "output_text")?.text;
    const { lines, sticker } = JSON.parse(raw);
    if (!Array.isArray(lines) || lines.length < 1 || lines.length > 2 || !moods.includes(sticker)) return "";
    const prev = state.turns?.at(-1)?.[1];
    const parts = lines.map((l) => visibleText(l, prev)).filter(Boolean);
    const answer = [...new Set(parts)].join(literal ? "\n" : "\n\n");
    if (!answer || (!literal && stuck(t, answer, state.turns))) return "";
    io.sticker = literal ? "none" : sticker;
    return answer;
  } catch {
    return "";
  }
}
