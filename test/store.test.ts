import { beforeEach, describe, expect, it } from "vitest";
import { createStore } from "../public/store.js";
import { makeServer } from "./client";

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

let server: ReturnType<typeof makeServer>;
let clock: number;
beforeEach(() => { server = makeServer(); clock = 1_000_000; });

async function phone(first = false) {
  const b = server.browser();
  await (first ? b.signup("ogrenci") : b.login("ogrenci"));
  const net = { down: false, before: null as null | (() => void) };
  const storage = memory();
  const make = () => createStore({
    storage, now: () => clock++,
    send: async (body: any) => {
      if (net.down) throw new Error("internet yok");
      const r = await b.sync(body.since, body.changes);
      net.before?.();
      if (r.status !== 200) throw new Error(String(r.status));
      return r.data;
    },
  });
  const store = make();
  store.signIn("ogrenci");
  return { store, net, make };
}

describe("cihazdaki kopya", () => {
  it("bir telefonda yapilan digerinde gorunur", async () => {
    const a = await phone(true), b = await phone();
    a.store.set({ term: { start: "2026-09-28", weeks: 14 }, "answer:fiz:s1:1": "yes" });
    await a.store.sync();
    expect(await b.store.sync()).toBe(true);
    expect(b.store.records()).toEqual({ term: { start: "2026-09-28", weeks: 14 }, "answer:fiz:s1:1": "yes" });
    expect(await b.store.sync()).toBe(false);
  });

  it("internet yokken verilen cevap uygulama kapansa da kalir, sonra gider", async () => {
    const a = await phone(true), b = await phone();
    a.net.down = true;
    a.store.set({ "answer:fiz:s1:1": "no" });
    await expect(a.store.sync()).rejects.toThrow("internet yok");
    const reopened = a.make();
    expect(reopened.records()).toEqual({ "answer:fiz:s1:1": "no" });
    expect(reopened.waiting()).toBe(1);
    a.net.down = false;
    await reopened.sync();
    expect(reopened.waiting()).toBe(0);
    await b.store.sync();
    expect(b.store.records()).toEqual({ "answer:fiz:s1:1": "no" });
  });

  it("gonderim surerken yapilan degisiklik ezilmez", async () => {
    const a = await phone(true), b = await phone();
    a.store.set({ "answer:fiz:s1:1": "yes" });
    a.net.before = () => { a.net.before = null; a.store.set({ "answer:fiz:s1:1": "off" }); };
    await a.store.sync();
    expect(a.store.records()["answer:fiz:s1:1"]).toBe("off");
    expect(a.store.waiting()).toBe(0);
    await b.store.sync();
    expect(b.store.records()["answer:fiz:s1:1"]).toBe("off");
  });

  it("ayni kayitta son degisiklik iki telefonda da kalir", async () => {
    const a = await phone(true), b = await phone();
    a.store.set({ "answer:fiz:s1:1": "yes" });
    b.store.set({ "answer:fiz:s1:1": "no" });
    await b.store.sync();
    await a.store.sync();
    await b.store.sync();
    expect(a.store.records()).toEqual({ "answer:fiz:s1:1": "no" });
    expect(b.store.records()).toEqual({ "answer:fiz:s1:1": "no" });
  });

  it("500'den cok degisiklik parca parca gider", async () => {
    const a = await phone(true), b = await phone();
    a.store.set(Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`answer:fiz:s${i}:1`, "yes"])));
    await a.store.sync();
    await b.store.sync();
    expect(Object.keys(b.store.records())).toHaveLength(900);
  });

  it("baska hesapla girince onceki hesabin verisi gorunmez", async () => {
    const a = await phone(true);
    a.store.set({ term: 1 });
    a.store.signOut();
    expect(a.store.username()).toBeNull();
    a.store.signIn("ogrenci");
    expect(a.store.records()).toEqual({ term: 1 });
    a.store.signIn("baska");
    expect(a.store.records()).toEqual({});
  });
});
