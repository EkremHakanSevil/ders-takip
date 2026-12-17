import { beforeEach, describe, expect, it } from "vitest";
import { dispatchDue } from "../src/dispatch";
import { makeServer, subscription } from "./client";

const NOW = 100_000_000;
const HOUR = 3_600_000;
let db: ReturnType<typeof makeServer>["DB"];
let phone: any;
let sent: any[];
const sender = (status: number) => async (_sub: any, payload: any) => {
  sent.push(payload);
  return status;
};
const seed = (ats: number[]) =>
  phone.call("PUT", "/api/reminders", { reminders: ats.map((at) => ({ at, title: `t${at}`, body: "b", url: "/" })) });
const left = () => db.rows("SELECT at FROM reminders ORDER BY at").map((r) => r.at);

beforeEach(async () => {
  const server = makeServer();
  db = server.DB;
  phone = server.browser();
  await phone.signup("ogrenci");
  await phone.call("PUT", "/api/device", { subscription: subscription() });
  sent = [];
});

describe("dispatchDue", () => {
  it("zamani geleni bir kez yollar, gelecekteki bekler", async () => {
    await seed([NOW - 1000, NOW, NOW + 60_000]);
    await dispatchDue(db, sender(201), NOW);
    await dispatchDue(db, sender(201), NOW);
    expect(sent).toEqual([
      { title: `t${NOW - 1000}`, body: "b", url: "/" },
      { title: `t${NOW}`, body: "b", url: "/" },
    ]);
    expect(left()).toEqual([NOW + 60_000]);
  });

  it("gecici hatada ve ag hatasinda kayit kalir, sonra yollanir", async () => {
    await seed([NOW]);
    await dispatchDue(db, sender(500), NOW);
    await dispatchDue(db, async () => { throw new Error("ag"); }, NOW);
    expect(left()).toEqual([NOW]);
    await dispatchDue(db, sender(201), NOW + 60_000);
    expect(left()).toEqual([]);
  });

  it("2 saatten eski kayit yollanmadan silinir", async () => {
    await seed([NOW - 2 * HOUR - 1, NOW - 2 * HOUR]);
    await dispatchDue(db, sender(201), NOW);
    expect(sent).toHaveLength(1);
    expect(left()).toEqual([]);
  });

  it.each([404, 410])("%i gelirse cihaz ve listesi silinir", async (status) => {
    await seed([NOW, NOW + HOUR]);
    await dispatchDue(db, sender(status), NOW);
    expect(left()).toEqual([]);
    expect(db.rows("SELECT * FROM devices")).toEqual([]);
  });

  it("tek cagrida en cok 8 yollar, kalani sonrakine birakir", async () => {
    await seed(Array.from({ length: 12 }, (_, i) => NOW - i));
    await dispatchDue(db, sender(201), NOW);
    expect(sent).toHaveLength(8);
    await dispatchDue(db, sender(201), NOW);
    expect(sent).toHaveLength(12);
  });
});
