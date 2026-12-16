import { b64uEncode } from "./webpush";
import { bad, HttpError, isText, noContent, readJson, type Env } from "./http";

const DAY = 86_400_000;
const SESSION_DAYS = 400; // Tarayicilarin cerez icin izin verdigi en uzun sure
const WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 10;
const COOKIE = "__Host-oturum";

export interface Session {
  id: string;
  accountId: string;
  username: string;
  /** Oturum suresi uzatildiysa yanita eklenecek cerez. */
  renewCookie?: string;
}

const randomText = (bytes: number) => b64uEncode(crypto.getRandomValues(new Uint8Array(bytes)));

async function sha256(text: string): Promise<string> {
  return b64uEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

/** Iki ozeti, farkin yerini sizdirmadan karsilastirir. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Sifre cihazda PBKDF2 ile turetilip gelir (public/api.js); burada yuksek entropili
// deger tuzlanip ozetlenir. Agir hesap sunucuda yapilmaz: ucretsiz planda islemci siniri var.
const hashKey = (salt: string, key: string) => sha256(`sifre:${salt}:${key}`);
const hashRecovery = (code: string) => sha256(`kurtarma:${code}`);

function parseUsername(v: unknown): string {
  const name = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!/^[a-z0-9._-]{3,24}$/.test(name)) throw bad("kullanici-adi");
  return name;
}

function parseKey(v: unknown): string {
  if (typeof v !== "string" || !/^[\w-]{43}$/.test(v)) throw bad();
  return v;
}

function parseRecovery(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Z2-9]{20}$/.test(v)) throw bad("kurtarma-kodu");
  return v;
}

const parseLabel = (v: unknown) => (isText(v, 40) ? v : "Cihaz");

/**
 * Deneme sinirini uygular. Sayac kontrolden once artar ki ayni anda gelen istekler
 * siniri asamasin; islem basariliysa geri alinir.
 */
async function limited<T>(req: Request, env: Env, username: string | null, work: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const keys = [`ip:${req.headers.get("CF-Connecting-IP") ?? "yok"}`, ...(username ? [`ad:${username}`] : [])];
  const counts = await Promise.all(
    keys.map((key) =>
      env.DB.prepare(
        `INSERT INTO attempts (key, count, resets_at) VALUES (?1, 1, ?2)
         ON CONFLICT (key) DO UPDATE SET
           count = CASE WHEN resets_at <= ?3 THEN 1 ELSE count + 1 END,
           resets_at = CASE WHEN resets_at <= ?3 THEN ?2 ELSE resets_at END
         RETURNING count`,
      )
        .bind(key, now + WINDOW_MS, now)
        .first<{ count: number }>(),
    ),
  );
  if (counts.some((c) => c!.count > MAX_FAILS)) throw new HttpError(429, "cok-deneme");
  const result = await work();
  await env.DB.batch(keys.map((key) => env.DB.prepare("UPDATE attempts SET count = count - 1 WHERE key = ? AND count > 0").bind(key)));
  return result;
}

const cookie = (token: string, maxAge = SESSION_DAYS * 86_400) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

async function openSession(env: Env, accountId: string, label: string): Promise<string> {
  const token = randomText(32);
  await env.DB.prepare("INSERT INTO sessions (id, account_id, label, last_seen) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), accountId, label, Date.now())
    .run();
  return cookie(token);
}

/** Oturumlari, bagli cihaz ve bildirimleriyle birlikte siler. `where` yalnizca bu dosyadaki sabit metinlerdir. */
function closeSessions(db: D1Database, where: string, ...args: string[]): D1PreparedStatement[] {
  const ids = `SELECT id FROM sessions WHERE ${where}`;
  return [
    db.prepare(`DELETE FROM reminders WHERE device_id IN (${ids})`).bind(...args),
    db.prepare(`DELETE FROM devices WHERE id IN (${ids})`).bind(...args),
    db.prepare(`DELETE FROM sessions WHERE ${where}`).bind(...args),
  ];
}

export async function requireSession(req: Request, env: Env): Promise<Session> {
  const token = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`).exec(req.headers.get("Cookie") ?? "")?.[1];
  if (!token) throw new HttpError(401, "oturum-yok");
  const id = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT s.account_id, s.last_seen, a.username FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.id = ?",
  )
    .bind(id)
    .first<{ account_id: string; last_seen: number; username: string }>();
  const now = Date.now();
  if (!row || row.last_seen < now - SESSION_DAYS * DAY) throw new HttpError(401, "oturum-yok");

  const session: Session = { id, accountId: row.account_id, username: row.username };
  if (row.last_seen < now - DAY) {
    await env.DB.prepare("UPDATE sessions SET last_seen = ? WHERE id = ?").bind(now, id).run();
    session.renewCookie = cookie(token);
  }
  return session;
}

export async function signup(req: Request, env: Env): Promise<Response> {
  const b = await readJson(req);
  return limited(req, env, null, async () => {
    if (!env.INVITE_CODE || !isText(b.invite, 100) || !same(await sha256(b.invite.trim().toUpperCase()), await sha256(env.INVITE_CODE))) {
      throw new HttpError(403, "davet-kodu");
    }
    const username = parseUsername(b.username);
    const key = parseKey(b.key);
    const recovery = parseRecovery(b.recovery);
    const id = randomText(16);
    const salt = randomText(16);
    const made = await env.DB.prepare(
      "INSERT INTO accounts (id, username, salt, key_hash, recovery_hash) VALUES (?, ?, ?, ?, ?) ON CONFLICT (username) DO NOTHING RETURNING id",
    )
      .bind(id, username, salt, await hashKey(salt, key), await hashRecovery(recovery))
      .first();
    if (!made) throw new HttpError(409, "ad-alinmis");
    return Response.json({ username }, { status: 201, headers: { "Set-Cookie": await openSession(env, id, parseLabel(b.label)) } });
  });
}

interface Account {
  id: string;
  salt: string;
  key_hash: string;
  recovery_hash: string;
}

const findAccount = (env: Env, username: string) =>
  env.DB.prepare("SELECT id, salt, key_hash, recovery_hash FROM accounts WHERE username = ?").bind(username).first<Account>();

export async function login(req: Request, env: Env): Promise<Response> {
  const b = await readJson(req);
  const username = parseUsername(b.username);
  const key = parseKey(b.key);
  return limited(req, env, username, async () => {
    const account = await findAccount(env, username);
    const hash = await hashKey(account?.salt ?? "", key);
    if (!account || !same(hash, account.key_hash)) throw new HttpError(401, "giris-hatali");
    return Response.json({ username }, { headers: { "Set-Cookie": await openSession(env, account.id, parseLabel(b.label)) } });
  });
}

async function setPassword(env: Env, accountId: string, key: string, recovery: string, keepSession: string): Promise<void> {
  const salt = randomText(16);
  await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET salt = ?, key_hash = ?, recovery_hash = ? WHERE id = ?").bind(
      salt,
      await hashKey(salt, key),
      await hashRecovery(recovery),
      accountId,
    ),
    ...closeSessions(env.DB, "account_id = ? AND id <> ?", accountId, keepSession),
  ]);
}

export async function recover(req: Request, env: Env): Promise<Response> {
  const b = await readJson(req);
  const username = parseUsername(b.username);
  const recovery = parseRecovery(b.recovery);
  const key = parseKey(b.key);
  const newRecovery = parseRecovery(b.newRecovery);
  return limited(req, env, username, async () => {
    const account = await findAccount(env, username);
    const hash = await hashRecovery(recovery);
    if (!account || !same(hash, account.recovery_hash)) throw new HttpError(401, "kurtarma-hatali");
    await setPassword(env, account.id, key, newRecovery, "");
    return Response.json({ username }, { headers: { "Set-Cookie": await openSession(env, account.id, parseLabel(b.label)) } });
  });
}

export async function changePassword(req: Request, env: Env, s: Session): Promise<Response> {
  const b = await readJson(req);
  await setPassword(env, s.accountId, parseKey(b.key), parseRecovery(b.newRecovery), s.id);
  return noContent();
}

export async function me(env: Env, s: Session): Promise<Response> {
  const { results } = await env.DB.prepare("SELECT id, label, last_seen FROM sessions WHERE account_id = ? ORDER BY last_seen DESC")
    .bind(s.accountId)
    .all<{ id: string; label: string; last_seen: number }>();
  return Response.json({
    username: s.username,
    sessions: results.map((r) => ({ id: r.id, label: r.label, lastSeen: r.last_seen, current: r.id === s.id })),
  });
}

export async function logout(env: Env, s: Session): Promise<Response> {
  await env.DB.batch(closeSessions(env.DB, "id = ?", s.id));
  return noContent({ "Set-Cookie": cookie("", 0) });
}

export async function closeOther(env: Env, s: Session, id: string): Promise<Response> {
  await env.DB.batch(closeSessions(env.DB, "id = ? AND account_id = ?", id, s.accountId));
  return noContent();
}

export async function deleteAccount(req: Request, env: Env, s: Session): Promise<Response> {
  const key = parseKey((await readJson(req)).key);
  return limited(req, env, s.username, async () => {
    const account = await findAccount(env, s.username);
    if (!account || !same(await hashKey(account.salt, key), account.key_hash)) throw new HttpError(401, "sifre-hatali");
    await env.DB.batch([
      ...closeSessions(env.DB, "account_id = ?", s.accountId),
      env.DB.prepare("DELETE FROM records WHERE account_id = ?").bind(s.accountId),
      env.DB.prepare("DELETE FROM accounts WHERE id = ?").bind(s.accountId),
    ]);
    return noContent({ "Set-Cookie": cookie("", 0) });
  });
}

export const cleanAttempts = (db: D1Database, now: number) => db.prepare("DELETE FROM attempts WHERE resets_at <= ?").bind(now).run();
