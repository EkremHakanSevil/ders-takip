import { describe, expect, it } from "vitest";
import { b64uDecode, b64uEncode, encryptPayload, sendPush, vapidHeader } from "../src/webpush";

// RFC 8291, Appendix A
const sub = {
  endpoint: "https://web.push.apple.com/abc",
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};

async function makeVapid() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const jwk = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  return { pair, keys: { publicKey: b64uEncode(raw), privateKey: jwk.d!, subject: "https://ders.example" } };
}

describe("encryptPayload", () => {
  it("RFC 8291 ornegini birebir uretir", async () => {
    const out = await encryptPayload(new TextEncoder().encode("When I grow up, I want to be a watermelon"), sub, {
      salt: b64uDecode("DGv6ra1nlYgDCS1FRnbzlw"),
      serverPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      serverPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    });
    expect(b64uEncode(out)).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("her seferinde farkli tuz kullanir", async () => {
    const msg = new TextEncoder().encode("x");
    expect(b64uEncode(await encryptPayload(msg, sub))).not.toBe(b64uEncode(await encryptPayload(msg, sub)));
  });
});

describe("vapidHeader", () => {
  it("imza acik anahtarla dogrulanir, aud push sunucusunun kokenidir", async () => {
    const { pair, keys } = await makeVapid();
    const now = Date.UTC(2026, 11, 16, 12);
    const header = await vapidHeader(sub.endpoint, keys, now);
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(m[2]).toBe(keys.publicKey);
    const [h, p, s] = m[1]!.split(".") as [string, string, string];
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, b64uDecode(s), new TextEncoder().encode(`${h}.${p}`));
    expect(ok).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(b64uDecode(p)))).toEqual({
      aud: "https://web.push.apple.com",
      exp: now / 1000 + 12 * 3600,
      sub: "https://ders.example",
    });
  });
});

describe("sendPush", () => {
  it("dogru basliklarla yollar ve durumu dondurur", async () => {
    const { keys } = await makeVapid();
    let seen: { url: string; init: any } | undefined;
    const status = await sendPush(sub, { title: "Fizik bitti" }, keys, Date.now(), async (url: any, init: any) => {
      seen = { url, init };
      return new Response(null, { status: 201 });
    });
    expect(status).toBe(201);
    expect(seen!.url).toBe(sub.endpoint);
    expect(seen!.init.method).toBe("POST");
    expect(seen!.init.headers).toMatchObject({ TTL: "14400", Urgency: "high", "Content-Encoding": "aes128gcm" });
  });
});
