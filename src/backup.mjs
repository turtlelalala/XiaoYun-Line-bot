import { history, personality, visibleText } from "./character.mjs";

// Only exchanges positively tagged as text can cross to a second provider.
// Size + output bounds keep even worst-case short-context use below $0.002
// at standard rates ($0.10 input, $0.50 output per million tokens).
export async function backup({ t, state, iso, hour, env, io }) {
  if (
    !env.OPENAI_API_KEY ||
    env.OPENAI_MODE !== "text-backup" ||
    !(Date.parse(env.OPENAI_GRANT_UNTIL) > (io.now?.valueOf() ?? Date.now()))
  )
    return "";
  const input = history(state, "text").slice(-6);
  input.push({ role: "user", content: t.slice(0, 900) });
  const request = {
    model: "gpt-6-luna",
    reasoning: { effort: "low" },
    service_tier: "default",
    store: false,
    max_output_tokens: 384,
    instructions: personality(iso, hour, env.CAT_BIRTHDAY),
    input,
  };
  const size = () => new TextEncoder().encode(JSON.stringify(request)).length;
  while (input.length > 1 && size() > 7000) input.splice(0, 2);
  if (size() > 7000 || io.reserve?.() !== true) return "";
  try {
    const fetcher = io.fetch;
    const res = await fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.OPENAI_API_KEY },
      body: JSON.stringify(request),
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      if ([400, 401, 402, 403, 404, 429].includes(res.status)) io.cooldown?.();
      return "";
    }
    const data = await res.json();
    if (data.status !== "completed") return "";
    const reply = data.output?.find((item) => item.type === "message");
    const part = reply?.content?.find((item) => item.type === "output_text");
    return visibleText(part?.text, state.turns?.at(-1)?.[1]);
  } catch {
    return "";
  }
}
