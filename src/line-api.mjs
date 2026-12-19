// Never include provider bodies, tokens or recipient IDs in errors or logs.
export const validUid = (uid) => /^U[a-f0-9]{32}$/.test(uid || "");

export async function lineApi(env, fetcher, path, body, key) {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN) throw Error("missing LINE token");
  const response = await fetcher("https://api.line.me/v2/bot/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + env.LINE_CHANNEL_ACCESS_TOKEN,
      "Content-Type": "application/json",
      ...(key ? { "X-Line-Retry-Key": key } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: "manual",
    signal: AbortSignal.timeout(7000),
  });
  if (key && response.status === 409 && response.headers.get("x-line-accepted-request-id"))
    return { duplicate: true };
  if (!response.ok) throw Object.assign(Error("LINE request failed"), { status: response.status });
  if (path === "message/reply") return;
  return response.json();
}

export async function profile(env, fetcher, uid) {
  if (!validUid(uid)) throw Error("invalid recipient");
  const p = await lineApi(env, fetcher, "profile/" + uid);
  if (p?.userId !== uid || typeof p.displayName !== "string") return "";
  return p.displayName.trim().normalize("NFC");
}

export async function pushAllowance(env, fetcher) {
  const info = await lineApi(env, fetcher, "info");
  if (!/小[雲昀]|xiao.?yun/i.test(info.displayName || "")) throw Error("unexpected account");
  const quota = await lineApi(env, fetcher, "message/quota");
  const limit = quota.value;
  if (
    quota.type !== "limited" ||
    !Number.isSafeInteger(limit) ||
    limit <= 0 ||
    (limit > 200 && limit !== 500)
  )
    return 0;
  const { totalUsage } = await lineApi(env, fetcher, "message/quota/consumption");
  return Number.isSafeInteger(totalUsage) && totalUsage >= 0
    ? Math.max(0, Math.min(limit, 100) - 5 - totalUsage)
    : 0;
}
