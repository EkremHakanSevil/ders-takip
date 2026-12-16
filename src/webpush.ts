// Web Push gonderimi: RFC 8291 (sifreleme) ve RFC 8292 (VAPID). Yalnizca WebCrypto kullanir.

export interface PushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

type Bytes = Uint8Array<ArrayBuffer>;
const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;
const RECORD_SIZE = 4096;
/** Telefon cevrimdisiyken bildirimin gecerli kalacagi sure (sn). */
const TTL_SECONDS = 4 * 3600;

export function b64uEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uDecode(text: string): Bytes {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Sikistirilmamis acik anahtardan (0x04 | x | y) ve istege bagli gizli anahtardan JWK kurar. */
function toJwk(publicKey: Uint8Array, privateKey?: string): JsonWebKey {
  return {
    kty: "EC",
    crv: "P-256",
    x: b64uEncode(publicKey.slice(1, 33)),
    y: b64uEncode(publicKey.slice(33, 65)),
    ...(privateKey ? { d: privateKey } : {}),
  };
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

export async function encryptPayload(
  plain: Uint8Array,
  sub: Pick<PushSub, "p256dh" | "auth">,
  fixed?: { salt: Bytes; serverPublic: string; serverPrivate: string },
): Promise<Bytes> {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const clientPublic = b64uDecode(sub.p256dh);

  let serverPublic: Bytes;
  let serverPrivate: CryptoKey;
  if (fixed) {
    serverPublic = b64uDecode(fixed.serverPublic);
    serverPrivate = await crypto.subtle.importKey("jwk", toJwk(serverPublic, fixed.serverPrivate), curve, false, ["deriveBits"]);
  } else {
    const pair = (await crypto.subtle.generateKey(curve, true, ["deriveBits"])) as CryptoKeyPair;
    serverPublic = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
    serverPrivate = pair.privateKey;
  }

  const clientKey = await crypto.subtle.importKey("raw", clientPublic, curve, false, []);
  // Cloudflare tipleri alani "$public" diye adlandiriyor, calisma aninda standart "public" bekleniyor.
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: clientKey } as any, serverPrivate, 256));

  const ikm = await hkdf(b64uDecode(sub.auth), secret, concat(utf8("WebPush: info\0"), clientPublic, serverPublic), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // 0x02: son (ve tek) kayit isareti
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plain, new Uint8Array([2]))));

  const header = new Uint8Array(5);
  new DataView(header.buffer).setUint32(0, RECORD_SIZE);
  header[4] = serverPublic.length;
  return concat(salt, header, serverPublic, sealed);
}

export async function vapidHeader(endpoint: string, keys: VapidKeys, nowMs: number): Promise<string> {
  const part = (o: object) => b64uEncode(utf8(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + 12 * 3600,
    sub: keys.subject,
  })}`;
  const key = await crypto.subtle.importKey(
    "jwk",
    toJwk(b64uDecode(keys.publicKey), keys.privateKey),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(unsigned));
  return `vapid t=${unsigned}.${b64uEncode(new Uint8Array(sig))}, k=${keys.publicKey}`;
}

export async function sendPush(
  sub: PushSub,
  payload: object,
  keys: VapidKeys,
  nowMs: number,
  fetcher: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init),
): Promise<number> {
  const res = await fetcher(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(sub.endpoint, keys, nowMs),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(TTL_SECONDS),
      Urgency: "high",
    },
    body: await encryptPayload(utf8(JSON.stringify(payload)), sub),
  });
  if (!res.ok) console.warn("push basarisiz", res.status, (await res.text()).slice(0, 200));
  return res.status;
}
