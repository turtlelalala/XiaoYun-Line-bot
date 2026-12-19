// Web Crypto authenticated encryption. Storage and transport keys have separate scopes.
const enc = (s) => new TextEncoder().encode(s);
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64 = (data) => btoa(String.fromCharCode(...new Uint8Array(data)));
const keyOf = (secret, op) => crypto.subtle.importKey("raw", bytes(secret), "AES-GCM", false, [op]);

export async function seal(secret, context, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc(context) },
    await keyOf(secret, "encrypt"),
    enc(value),
  );
  return b64(iv) + "." + b64(data);
}
export async function unseal(secret, context, sealed) {
  const [iv, data] = sealed.split(".");
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(iv), additionalData: enc(context) },
    await keyOf(secret, "decrypt"),
    bytes(data),
  );
  return new TextDecoder().decode(plaintext);
}

async function key(secret, op) {
  return crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, [op]);
}
export async function sign(secret, value) {
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret, "sign"), enc(value)));
  return btoa(String.fromCharCode(...bytes));
}

export async function verify(data, signature, secret) {
  if (!secret || !/^[+/a-zA-Z0-9]{43}=$/.test(signature || "")) return false;
  try {
    return await crypto.subtle.verify(
      "HMAC",
      await key(secret, "verify"),
      bytes(signature),
      typeof data === "string" ? enc(data) : data,
    );
  } catch {
    return false;
  }
}
