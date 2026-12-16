import { afterEach, describe, expect, it } from "vitest";
import { sessionsOf, weekOf } from "../public/core/calendar.js";
import { courseStatus, sessionState, statusText, toOfThem } from "../public/core/attendance.js";
import { buildReminders, readState } from "../public/core/reminders.js";

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
afterEach(() => { process.env.TZ = TZ; });

const at = (s: string) => new Date(s).getTime();
const term = { start: "2026-09-28", weeks: 14 }; // Pazartesi
const fizik = { name: "Fizik", percent: 60, slots: [{ id: "s1", day: 2, start: "14:00", end: "16:00" }] };
const sessions = sessionsOf("fiz", fizik, term);
const ans = (...list: (string | null)[]) => Object.fromEntries(list.map((v, i) => [`fiz:s1:${i + 1}`, v]).filter(([, v]) => v));
const status = (answers: any, now: number, percent = 60, off = new Set<number>(), list = sessions) => courseStatus(list, percent, answers, off, now);
const y = "yes", n = "no";
const afterWeek = (w: number) => sessions[w - 1]!.endAt + 1;

describe("takvim", () => {
  it("her hafta icin bir ders uretir, yerel saatle", () => {
    expect(sessions).toHaveLength(14);
    expect(sessions[0]).toEqual({ key: "fiz:s1:1", courseId: "fiz", slotId: "s1", week: 1, startAt: at("2026-09-29T14:00"), endAt: at("2026-09-29T16:00") });
    expect(sessions[13]!.startAt).toBe(at("2026-12-29T14:00"));
  });

  it("donem hafta ortasinda baslarsa onceki gunler sayilmaz", () => {
    const list = sessionsOf("fiz", fizik, { start: "2026-09-30", weeks: 3 });
    expect(list.map((s) => s.week)).toEqual([2, 3]);
    expect(list[0]!.startAt).toBe(at("2026-10-06T14:00"));
  });

  it("kis saatine geciste ders saati yerelde sabit kalir", () => {
    process.env.TZ = "Europe/Berlin";
    const list = sessionsOf("fiz", fizik, term);
    for (const s of list) expect(new Date(s.startAt).getHours()).toBe(14);
    expect(list[4]!.startAt - list[3]!.startAt).toBe(7 * 86_400_000 + 3_600_000);
  });

  it("hafta numarasi", () => {
    expect(weekOf(term, at("2026-09-28T00:00"))).toBe(1);
    expect(weekOf(term, at("2026-10-04T23:59"))).toBe(1);
    expect(weekOf(term, at("2026-12-16T12:00"))).toBe(12);
    expect(weekOf(term, at("2026-09-27T12:00"))).toBe(0);
  });

  it("gunleri sirali verir", () => {
    const list = sessionsOf("k", { slots: [{ id: "b", day: 4, start: "09:00", end: "10:00" }, { id: "a", day: 1, start: "09:00", end: "10:00" }] }, { start: "2026-09-28", weeks: 2 });
    expect(list.map((s) => s.key)).toEqual(["k:a:1", "k:b:1", "k:a:2", "k:b:2"]);
  });
});

describe("devamsizlik", () => {
  it("tasarimdaki ornek: 14 hafta, %60, 8. hafta sonunda 5 girdi 3 kacirdi", () => {
    const s = status(ans(y, n, y, y, n, y, n, y), afterWeek(8));
    expect(s).toEqual({ level: "pace", total: 14, required: 9, attended: 5, missed: 3, remaining: 6, pending: 0, need: 4, budget: 2, percent: 63, exhaustWeek: 14 });
    expect(statusText(s).text).toBe("Bu hızla 14. haftada hakkın bitiyor. Kalan 6 dersin en az 4'üne git.");
  });

  it("hic cevap yokken yuzde gosterilmez, durum rahat", () => {
    expect(status({}, 0)).toMatchObject({ level: "ok", percent: null, need: 9, budget: 5, pending: 0 });
  });

  it("cevap bekleyen ders devamsizlik sayilmaz", () => {
    expect(status(ans(y, null, y), afterWeek(4))).toMatchObject({ missed: 0, pending: 2, remaining: 12, budget: 5 });
  });

  it("tek devamsizlik tempo uyarisi vermez", () => {
    expect(status(ans(n), afterWeek(1)).level).toBe("ok");
    expect(status(ans(n, n), afterWeek(2))).toMatchObject({ level: "pace", exhaustWeek: 5 });
  });

  it("son hak, hak bitti, sinir asildi", () => {
    expect(status(ans(n, n, n, n), afterWeek(4))).toMatchObject({ level: "last", budget: 1 });
    expect(status(ans(n, n, n, n, n), afterWeek(5))).toMatchObject({ level: "none", budget: 0, need: 9, remaining: 9 });
    expect(status(ans(n, n, n, n, n, n), afterWeek(6))).toMatchObject({ level: "over", budget: -1 });
  });

  it("sart dolunca garantide, kacirsa bile", () => {
    expect(status(ans(y, y, y, y, y, y, y, y, y, n, n, n), afterWeek(12))).toMatchObject({ level: "safe", need: 0 });
    expect(status({}, 0, 0).level).toBe("safe");
    expect(statusText(status({}, 0, 0)).text).toBe("Bu derste devam zorunluluğu yok.");
  });

  it("yuzde 100 zorunlulukta bastan hak yoktur", () => {
    expect(status({}, 0, 100)).toMatchObject({ level: "none", budget: 0, need: 14 });
  });

  it("yapilmayan ders ve tatil haftasi toplamdan duser, acik cevap tatili ezer", () => {
    expect(status({ "fiz:s1:1": "off" }, 0, 60, new Set([7, 8]))).toMatchObject({ total: 11, required: 7 });
    expect(sessionState(sessions[6]!, { "fiz:s1:7": "yes" }, new Set([7]))).toBe("yes");
    expect(sessionState(sessions[6]!, {}, new Set([7]))).toBe("off");
  });

  it("hic ders kalmazsa bos", () => {
    expect(status({}, 0, 60, new Set(), []).level).toBe("empty");
  });

  it("yuvarlama: gereken sayi yukari yuvarlanir, kesir hatasi olmaz", () => {
    expect(status({}, 0, 70, new Set(), sessions.slice(0, 10)).required).toBe(7);
    expect(status({}, 0, 70).required).toBe(10);
  });

  it("sayi ekleri", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 20, 30, 40, 50, 60].map(toOfThem)).toEqual([
      "1'ine", "2'sine", "3'üne", "4'üne", "5'ine", "6'sına", "7'sine", "8'ine", "9'una", "10'una", "12'sine", "20'sine", "30'una", "40'ına", "50'sine", "60'ına",
    ]);
  });
});

describe("bildirim listesi", () => {
  const records = (answers: Record<string, string>, extra = {}) => ({
    term, "course:fiz": fizik, "course:silinmis": null,
    ...Object.fromEntries(Object.entries(answers).map(([k, v]) => [`answer:${k}`, v])), ...extra,
  });

  it("gelecekteki her ders icin bitis saatinde sorar", () => {
    const list = buildReminders(readState(records(ans(y, y))), afterWeek(2));
    expect(list).toHaveLength(12);
    expect(list[0]).toEqual({ at: at("2026-10-13T16:00"), title: "Fizik bitti", body: "Derse girdin mi?", url: "/?yanit=fiz:s1:3" });
  });

  it("hak azalinca dersten bir saat once uyarir", () => {
    const none = buildReminders(readState(records(ans(n, n, n, n, n))), afterWeek(5));
    expect(none).toHaveLength(18);
    expect(none[0]).toEqual({ at: at("2026-11-03T13:00"), title: "1 saat sonra Fizik var", body: "Devamsızlık hakkın kalmadı, bu dersi kaçırma.", url: "/?ders=fiz" });
    const last = buildReminders(readState(records(ans(n, n, n, n))), afterWeek(4));
    expect(last[0]!.body).toBe("Tek devamsızlık hakkın kaldı.");
  });

  it("tatil haftasi, yapilmayan ve cevaplanmis ders icin bildirim yok", () => {
    const list = buildReminders(readState(records({ "fiz:s1:3": "off", "fiz:s1:4": "yes" }, { "offweek:5": true })), afterWeek(2));
    expect(list[0]!.at).toBe(sessions[5]!.endAt);
  });

  it("donem yoksa ya da ders yoksa bos; en cok 500", () => {
    expect(buildReminders(readState({}), 0)).toEqual([]);
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`course:c${i}`, fizik]));
    expect(buildReminders(readState({ term, ...many }), 0)).toHaveLength(500);
  });
});
