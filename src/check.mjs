import { respond } from "./cat.mjs";
import { run } from "./digest.mjs";

// Operator-triggered validation only. No message is sent to a LINE user.
// Never print provider bodies, the callback URL, channel details or quota counts.
export async function validate(env, io = { fetch }, probe = false) {
  const status = await run({ ...env, ACTION: "verify" }, io);
  const request = async (op, body) => {
    const r = await io.fetch("https://api.line.me/v2/bot/" + op, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(9000),
      redirect: "manual",
    });
    if (!r.ok) throw Error("validation failed");
    return r.json();
  };
  for (const items of [
    ["小雲", "白球", "餵小雲", "小雲的秘密", "小雲狀態"],
    ["功能", "台大行事曆", "台北天氣", "呼嚕", "更換城市"],
  ]) {
    const messages = [];
    for (const item of items) {
      const [message] = await respond(
        { type: "message", message: { type: "text", text: item } },
        {},
        { AUDIO_BASE_URL: "https://example.com" },
        io,
      );
      messages.push(message);
    }
    await request("message/validate/reply", { messages });
  }
  const spoken = [];
  for (const phrase of ["天氣設為台中。", "暫停早報", "清除記憶", "查一下桌球新聞", "台大什麼時候放寒假？"]) {
    const [message] = await respond(
      { type: "message", message: { type: "audio", id: "sample" } },
      {},
      {},
      { ...io, listen: async () => phrase },
    );
    spoken.push(message);
  }
  await request("message/validate/reply", { messages: spoken });
  if (probe) {
    const hook = await request("channel/webhook/endpoint");
    if (!hook.active || !hook.endpoint?.startsWith("https://")) throw Error("inactive callback");
    const result = await request("channel/webhook/test", {});
    if (!result.success || Number(result.statusCode) !== 200) throw Error("webhook not ready");
  }
  return status;
}
