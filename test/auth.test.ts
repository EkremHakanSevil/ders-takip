import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INVITE, KEY_A, KEY_B, makeServer, RECOVERY, subscription } from "./client";

let s: ReturnType<typeof makeServer>;
beforeEach(() => { s = makeServer(); });
afterEach(() => { vi.useRealTimers(); });

describe("hesap acma", () => {
  it("davet koduyla acilir, oturum cerezi guvenli", async () => {
    const r = await s.browser().signup("ogrenci");
    expect(r.status).toBe(201);
    expect(r.cookie).toMatch(/^__Host-oturum=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=\d+$/);
  });

  it("yanlis davet, gecersiz ad, kisa anahtar ve alinmis ad reddedilir", async () => {
    expect((await s.browser().signup("ogrenci", { invite: "yanlis" })).status).toBe(403);
    expect((await s.browser().signup("a b")).status).toBe(400);
    expect((await s.browser().signup("ogrenci", { key: "x" })).status).toBe(400);
    expect((await s.browser().signup("ogrenci", { recovery: "kisa" })).status).toBe(400);
    expect((await s.browser().signup("ogrenci")).status).toBe(201);
    expect((await s.browser().signup("OGRENCI")).status).toBe(409);
  });

  it("sunucuda anahtar, kurtarma kodu ve oturum acik durmaz", async () => {
    const r = await s.browser().signup("ogrenci");
    const token = r.cookie!.split(";")[0]!.split("=")[1]!;
    const dump = JSON.stringify([s.DB.rows("SELECT * FROM accounts"), s.DB.rows("SELECT * FROM sessions")]);
    for (const secret of [KEY_A, RECOVERY, token]) expect(dump).not.toContain(secret);
  });

  it("davet kodu ayarlanmamissa kimse hesap acamaz", async () => {
    delete s.env.INVITE_CODE;
    expect((await s.browser().signup("ogrenci", { invite: "" })).status).not.toBe(201);
    expect((await s.browser().signup("ogrenci", { invite: undefined })).status).not.toBe(201);
  });
});

describe("giris", () => {
  it("dogru sifreyle girer; yanlis sifre ve olmayan ad ayni yaniti verir", async () => {
    await s.browser().signup("ogrenci");
    const b = s.browser();
    expect((await b.login("Ogrenci")).status).toBe(200);
    expect((await b.call("GET", "/api/me")).data).toMatchObject({ username: "ogrenci", sessions: [{}, {}] });
    const wrong = await s.browser().login("ogrenci", KEY_B);
    const missing = await s.browser().login("yok", KEY_B);
    expect(wrong.status).toBe(401);
    expect(missing).toEqual(wrong);
  });

  it("10 yanlis denemeden sonra dogru sifre de bekler, 15 dakika sonra acilir", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ["Date"] });
    await s.browser().signup("ogrenci");
    for (let i = 0; i < 10; i++) expect((await s.browser().login("ogrenci", KEY_B)).status).toBe(401);
    expect((await s.browser().login("ogrenci")).status).toBe(429);
    vi.setSystemTime(1_800_000_000_000 + 15 * 60_000 + 1);
    expect((await s.browser().login("ogrenci")).status).toBe(200);
  });

  it("ayni adresten davet kodu denemeleri de sinirli", async () => {
    const b = s.browser();
    for (let i = 0; i < 10; i++) await b.signup("ogrenci", { invite: `x${i}` });
    expect((await b.signup("ogrenci")).status).toBe(429);
  });

  it("basarili girisler sinira sayilmaz", async () => {
    await s.browser().signup("ogrenci");
    const b = s.browser();
    for (let i = 0; i < 15; i++) expect((await b.login("ogrenci")).status).toBe(200);
  });

  it("oturumsuz istek 401; baska siteden gelen istek 403", async () => {
    for (const [m, p] of [["GET", "/api/me"], ["POST", "/api/sync"], ["PUT", "/api/device"], ["PUT", "/api/reminders"], ["POST", "/api/password"], ["DELETE", "/api/account"]] as const) {
      expect((await s.browser().call(m, p, m === "GET" ? undefined : {})).status).toBe(401);
    }
    const b = s.browser();
    await b.signup("ogrenci");
    expect((await b.call("POST", "/api/sync", { since: 0, changes: [] }, { Origin: "https://kotu.example" })).status).toBe(403);
    expect((await b.call("POST", "/api/sync", { since: 0, changes: [] }, { Origin: "https://x.dev" })).status).toBe(200);
  });

  it("uzun sure kullanilmayan oturum duser", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ["Date"] });
    const b = s.browser();
    await b.signup("ogrenci");
    vi.setSystemTime(1_800_000_000_000 + 399 * 86_400_000);
    const again = await b.call("GET", "/api/me");
    expect(again.status).toBe(200);
    expect(again.cookie).toContain("__Host-oturum=");
    vi.setSystemTime(1_800_000_000_000 + (399 + 401) * 86_400_000);
    expect((await b.call("GET", "/api/me")).status).toBe(401);
  });
});

describe("sifre, kurtarma, cihazlar", () => {
  it("kurtarma kodu sifreyi yeniler, eski kod ve eski oturumlar gecersiz olur", async () => {
    const old = s.browser();
    await old.signup("ogrenci");
    const b = s.browser();
    const body = { username: "ogrenci", recovery: RECOVERY, key: KEY_B, newRecovery: "Z".repeat(20), label: "iPhone" };
    expect((await b.call("POST", "/api/recover", { ...body, recovery: "Y".repeat(20) })).status).toBe(401);
    expect((await b.call("POST", "/api/recover", body)).status).toBe(200);
    expect((await b.call("GET", "/api/me")).status).toBe(200);
    expect((await old.call("GET", "/api/me")).status).toBe(401);
    expect((await s.browser().login("ogrenci", KEY_A)).status).toBe(401);
    expect((await s.browser().login("ogrenci", KEY_B)).status).toBe(200);
    expect((await s.browser().call("POST", "/api/recover", body)).status).toBe(401);
  });

  it("acik cihazdan sifre yenilenir, diger oturumlar kapanir, kurtarma kodu degisir", async () => {
    const a = s.browser();
    const b = s.browser();
    await a.signup("ogrenci");
    await b.login("ogrenci");
    expect((await a.call("POST", "/api/password", { key: KEY_B, newRecovery: "Z".repeat(20) })).status).toBe(204);
    expect((await a.call("GET", "/api/me")).status).toBe(200);
    expect((await b.call("GET", "/api/me")).status).toBe(401);
    expect((await b.call("POST", "/api/recover", { username: "ogrenci", recovery: RECOVERY, key: KEY_A, newRecovery: RECOVERY, label: "x" })).status).toBe(401);
  });

  it("cikis ve uzaktan cikis, bildirimleri de kapatir", async () => {
    const a = s.browser();
    const b = s.browser();
    await a.signup("ogrenci");
    await b.login("ogrenci");
    await b.call("PUT", "/api/device", { subscription: subscription(1) });
    const other = (await a.call("GET", "/api/me")).data.sessions.find((x: any) => !x.current);
    expect(other.label).toBe("iPad");
    expect((await a.call("DELETE", `/api/sessions/${other.id}`)).status).toBe(204);
    expect((await b.call("GET", "/api/me")).status).toBe(401);
    expect(s.DB.rows("SELECT * FROM devices")).toEqual([]);
    expect((await a.call("POST", "/api/logout", {})).status).toBe(204);
    expect((await a.call("GET", "/api/me")).status).toBe(401);
  });

  it("baskasinin cihazini cikaramaz", async () => {
    const a = s.browser();
    const b = s.browser();
    await a.signup("ogrenci");
    await b.signup("baska");
    const id = (await a.call("GET", "/api/me")).data.sessions[0].id;
    await b.call("DELETE", `/api/sessions/${id}`);
    expect((await a.call("GET", "/api/me")).status).toBe(200);
  });

  it("hesap silme sifre ister ve yalniz o hesabin her seyini siler", async () => {
    const a = s.browser();
    const b = s.browser();
    await a.signup("ogrenci");
    await b.signup("baska");
    for (const [x, n] of [[a, 1], [b, 2]] as const) {
      await x.sync(0, [{ key: "term", value: { n }, at: 1 }]);
      await x.call("PUT", "/api/device", { subscription: subscription(n) });
      await x.call("PUT", "/api/reminders", { reminders: [{ at: 1, title: "t", body: "b", url: "/" }] });
    }
    expect((await a.call("DELETE", "/api/account", { key: KEY_B })).status).toBe(401);
    expect((await a.call("DELETE", "/api/account", { key: KEY_A })).status).toBe(204);
    for (const t of ["accounts", "sessions", "records", "devices", "reminders"]) expect(s.DB.rows(`SELECT * FROM ${t}`), t).toHaveLength(1);
    expect((await b.sync(0)).data.changes[0].value).toEqual({ n: 2 });
  });
});
void INVITE;
