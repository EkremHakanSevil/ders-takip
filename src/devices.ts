import type { Session } from "./auth";
import { bad, isText, noContent, readJson, type Env } from "./http";
import type { PushSub } from "./webpush";

export interface Reminder {
  /** Gonderilecegi an, epoch ms. */
  at: number;
  title: string;
  body: string;
  /** Dokununca acilacak uygulama ici yol. */
  url: string;
}

const MAX_REMINDERS = 500;
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)+notify\.windows\.com$/,
];

/** Sunucuya rastgele adreslere istek attirilmasin diye yalnizca bilinen push sunuculari. */
function isPushEndpoint(v: unknown): v is string {
  if (!isText(v, 1000) || !URL.canParse(v)) return false;
  const u = new URL(v);
  return u.protocol === "https:" && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
}

export function parseSubscription(s: any): PushSub | null {
  if (!s || !isPushEndpoint(s.endpoint) || !/^[\w-]{87}$/.test(s.p256dh) || !/^[\w-]{22}$/.test(s.auth)) return null;
  return { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth };
}

export function parseReminders(list: any): Reminder[] | null {
  if (!Array.isArray(list) || list.length > MAX_REMINDERS) return null;
  const out: Reminder[] = [];
  for (const r of list) {
    if (!Number.isSafeInteger(r?.at) || !isText(r.title, 100) || !isText(r.body, 300)) return null;
    if (!isText(r.url, 200) || !/^\/(?![/\\])/.test(r.url)) return null;
    out.push({ at: r.at, title: r.title, body: r.body, url: r.url });
  }
  return out;
}

export async function saveDevice(req: Request, env: Env, s: Session): Promise<Response> {
  const sub = parseSubscription((await readJson(req)).subscription);
  if (!sub) throw bad();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reminders WHERE device_id IN (SELECT id FROM devices WHERE id = ? OR endpoint = ?)").bind(s.id, sub.endpoint),
    env.DB.prepare("DELETE FROM devices WHERE id = ? OR endpoint = ?").bind(s.id, sub.endpoint),
    env.DB.prepare("INSERT INTO devices (id, account_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?, ?)").bind(
      s.id,
      s.accountId,
      sub.endpoint,
      sub.p256dh,
      sub.auth,
    ),
  ]);
  return noContent();
}

/** Listeyi hesabin butun cihazlari icin yeniler. */
export async function saveReminders(req: Request, env: Env, s: Session): Promise<Response> {
  const reminders = parseReminders((await readJson(req)).reminders);
  if (!reminders) throw bad();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reminders WHERE device_id IN (SELECT id FROM devices WHERE account_id = ?)").bind(s.accountId),
    // Tek sorguda: ucretsiz planda cagri basina sorgu sayisi sinirli.
    env.DB.prepare(
      `INSERT INTO reminders (device_id, at, title, body, url)
       SELECT d.id, j.value ->> 'at', j.value ->> 'title', j.value ->> 'body', j.value ->> 'url'
       FROM devices d, json_each(?) j WHERE d.account_id = ?`,
    ).bind(JSON.stringify(reminders), s.accountId),
  ]);
  return noContent();
}
