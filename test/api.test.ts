import { describe, expect, it } from "vitest";
import { handleApi } from "../src/api";
import { parseReminders, parseSubscription } from "../src/devices";
import { subscription } from "./client";

const r = { at: 2000, title: "Fizik bitti", body: "Derse girdin mi?", url: "/?yanit=fiz:s1:1" };

describe("dogrulama", () => {
  it("gecerli abonelik ve listeyi kabul eder", () => {
    expect(parseSubscription(subscription())).toEqual(subscription());
    expect(parseReminders([r])).toEqual([r]);
  });

  it.each([
    "https://example.com/push",
    "http://web.push.apple.com/abc",
    "https://web.push.apple.com.evil.com/abc",
    "https://evilpush.apple.com/abc",
    "https://user@web.push.apple.com:8443/abc",
    "cop",
  ])("yabanci adresi reddeder: %s", (endpoint) => expect(parseSubscription({ ...subscription(), endpoint })).toBeNull());

  it("bozuk hatirlatmayi, dis baglantiyi ve 500 ustunu reddeder", () => {
    expect(parseReminders([{ ...r, at: "yarin" }])).toBeNull();
    expect(parseReminders([{ ...r, url: "//evil.com" }])).toBeNull();
    expect(parseReminders(Array(501).fill(r))).toBeNull();
    expect(parseReminders(Array(500).fill(r))).not.toBeNull();
    expect(parseReminders(null)).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
});

it("acik anahtari verir, bilinmeyen yol 404", async () => {
  expect(await (await handleApi(new Request("https://x.dev/api/key"), { VAPID_PUBLIC: "PUB" } as any)).json()).toEqual({ publicKey: "PUB" });
  expect((await handleApi(new Request("https://x.dev/api/yok"), {} as any)).status).toBe(404);
});
