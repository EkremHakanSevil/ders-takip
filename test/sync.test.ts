import { beforeEach, describe, expect, it } from "vitest";
import { makeServer, subscription } from "./client";

let s: ReturnType<typeof makeServer>;
let a: any, b: any;
beforeEach(async () => {
  s = makeServer();
  a = s.browser();
  b = s.browser();
  await a.signup("ogrenci");
  await b.login("ogrenci");
});
const rec = (key: string, value: unknown, at: number) => ({ key, value, at });

describe("esitleme", () => {
  it("bir cihazin kaydi digerine gider, sonra yalniz yenilikler gelir", async () => {
    await a.sync(0, [rec("term", { start: "2026-09-28", weeks: 14 }, 10), rec("answer:fiz:s1:1", "yes", 11)]);
    const first = (await b.sync(0)).data;
    expect(first.changes).toHaveLength(2);
    expect(first.changes).toContainEqual(rec("term", { start: "2026-09-28", weeks: 14 }, 10));
    expect((await b.sync(first.cursor)).data.changes).toEqual([]);
    await a.sync(0, [rec("answer:fiz:s1:1", null, 12)]);
    expect((await b.sync(first.cursor)).data.changes).toEqual([rec("answer:fiz:s1:1", null, 12)]);
  });

  it("son degisiklik kazanir, gec gelen eski degisiklik ezmez ve yenisini ogrenir", async () => {
    const c0 = (await b.sync(0)).data.cursor;
    await a.sync(0, [rec("answer:fiz:s1:1", "yes", 100)]);
    const r = (await b.sync(c0, [rec("answer:fiz:s1:1", "no", 50)])).data;
    expect(r.changes).toEqual([rec("answer:fiz:s1:1", "yes", 100)]);
    await b.sync(r.cursor, [rec("answer:fiz:s1:1", "no", 150)]);
    expect((await a.sync(0)).data.changes).toEqual([rec("answer:fiz:s1:1", "no", 150)]);
  });

  it("saati ileri olan cihaz kaydi kilitleyemez", async () => {
    await a.sync(0, [rec("term", 1, Date.now() + 9e9)]);
    expect((await a.sync(0)).data.changes[0].at).toBeLessThanOrEqual(Date.now());
  });

  it("baska hesap goremez ve degistiremez", async () => {
    const c = s.browser();
    await c.signup("baska");
    await a.sync(0, [rec("term", "benim", 10)]);
    expect((await c.sync(0, [rec("term", "onun", 999)])).data.changes).toEqual([rec("term", "onun", 999)]);
    expect((await a.sync(0)).data.changes).toEqual([rec("term", "benim", 10)]);
  });

  it("bozuk istekleri reddeder", async () => {
    for (const body of [{ since: -1, changes: [] }, { since: 0 }, { since: 0, changes: [rec("yabanci:1", 1, 1)] }, { since: 0, changes: [rec("term", "x".repeat(5000), 1)] }, { since: 0, changes: [{ key: "term", at: 1 }] }, { since: 0, changes: [rec("term", 1, 1.5)] }, "{bozuk"]) {
      expect((await a.call("POST", "/api/sync", body)).status).toBe(400);
    }
    expect((await a.sync(0, Array.from({ length: 500 }, (_, i) => rec(`offweek:${i}`, true, 1)))).status).toBe(200);
    expect((await a.sync(0, Array(501).fill(rec("term", 1, 1)))).status).toBe(400);
  });
});

describe("bildirim listesi", () => {
  const list = (title: string) => ({ reminders: [{ at: 9, title, body: "b", url: "/" }] });

  it("liste hesabin butun cihazlarina yazilir, yenisi eskisinin yerine gecer", async () => {
    await a.call("PUT", "/api/device", { subscription: subscription(1) });
    await b.call("PUT", "/api/device", { subscription: subscription(2) });
    expect((await a.call("PUT", "/api/reminders", list("eski"))).status).toBe(204);
    await b.call("PUT", "/api/reminders", list("yeni"));
    expect(s.DB.rows("SELECT title FROM reminders")).toEqual([{ title: "yeni" }, { title: "yeni" }]);
  });

  it("baska hesabin listesine dokunmaz", async () => {
    const c = s.browser();
    await c.signup("baska");
    await a.call("PUT", "/api/device", { subscription: subscription(1) });
    await a.call("PUT", "/api/reminders", list("benim"));
    await c.call("PUT", "/api/reminders", list("onun"));
    expect(s.DB.rows("SELECT title FROM reminders")).toEqual([{ title: "benim" }]);
  });

  it("ayni telefon yeni oturumla gelirse eski kayit silinir", async () => {
    await a.call("PUT", "/api/device", { subscription: subscription(1) });
    await a.call("PUT", "/api/reminders", list("x"));
    await b.call("PUT", "/api/device", { subscription: subscription(1) });
    expect(s.DB.rows("SELECT * FROM devices")).toHaveLength(1);
    expect(s.DB.rows("SELECT * FROM reminders")).toEqual([]);
  });
});
