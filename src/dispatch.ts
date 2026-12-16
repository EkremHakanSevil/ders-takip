import type { PushSub } from "./webpush";

/** Ucretsiz planda cagri basina 10 ms islemci var; sifreleme bunu asarsa kayitlar silinemeden kesilir. */
const MAX_PER_RUN = 8;
const GIVE_UP_AFTER_MS = 2 * 3_600_000;

export type Send = (sub: PushSub, payload: { title: string; body: string; url: string }) => Promise<number>;

interface Row extends PushSub {
  id: number;
  device_id: string;
  title: string;
  body: string;
  url: string;
}

/** Zamani gelen bildirimleri yollar. Gecici hatada kayit kalir, sonraki dakika yeniden denenir. */
export async function dispatchDue(db: D1Database, send: Send, nowMs: number): Promise<void> {
  await db.prepare("DELETE FROM reminders WHERE at < ?").bind(nowMs - GIVE_UP_AFTER_MS).run();
  const { results } = await db
    .prepare(
      `SELECT r.id, r.device_id, r.title, r.body, r.url, d.endpoint, d.p256dh, d.auth
       FROM reminders r JOIN devices d ON d.id = r.device_id
       WHERE r.at <= ? ORDER BY r.at, r.id LIMIT ${MAX_PER_RUN}`,
    )
    .bind(nowMs)
    .all<Row>();
  if (results.length === 0) return;

  const done: number[] = [];
  const gone = new Set<string>();
  await Promise.all(
    results.map(async (r) => {
      const status = await send(
        { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
        { title: r.title, body: r.body, url: r.url },
      ).catch((e) => {
        console.warn("push gonderilemedi", String(e));
        return 0;
      });
      if (status >= 200 && status < 300) done.push(r.id);
      else if (status === 404 || status === 410) gone.add(r.device_id);
    }),
  );

  const doneJson = JSON.stringify(done);
  const goneJson = JSON.stringify([...gone]);
  await db.batch([
    db.prepare("DELETE FROM reminders WHERE id IN (SELECT value FROM json_each(?))").bind(doneJson),
    db.prepare("DELETE FROM reminders WHERE device_id IN (SELECT value FROM json_each(?))").bind(goneJson),
    db.prepare("DELETE FROM devices WHERE id IN (SELECT value FROM json_each(?))").bind(goneJson),
  ]);
}
