import type { Session } from "./auth";
import { bad, readJson, type Env } from "./http";

const MAX_CHANGES = 500;
const MAX_VALUE = 4000;
const KEY = /^(term|course:[\w-]{1,32}|answer:[\w-]{1,32}:[\w-]{1,32}:\d{1,3}|offweek:\d{1,3})$/;

/** Cihazin degisikliklerini yazar, `since` sonrasinda degisen her seyi dondurur. Son degisiklik kazanir. */
export async function sync(req: Request, env: Env, s: Session): Promise<Response> {
  const { since, changes } = await readJson(req);
  if (!Number.isSafeInteger(since) || since < 0 || !Array.isArray(changes) || changes.length > MAX_CHANGES) throw bad();
  const now = Date.now();
  const rows = changes.map((c) => {
    const value = JSON.stringify(c?.value);
    if (typeof c?.key !== "string" || !KEY.test(c.key) || value === undefined || value.length > MAX_VALUE) throw bad();
    if (!Number.isSafeInteger(c.at) || c.at < 0) throw bad();
    // Saati ileri olan bir cihaz, kaydi digerlerine kilitleyemesin.
    return { key: c.key, value, at: Math.min(c.at, now) };
  });

  const write = rows.length
    ? [
        env.DB.prepare("UPDATE accounts SET seq = seq + 1 WHERE id = ?").bind(s.accountId),
        env.DB.prepare(
          `INSERT INTO records (account_id, key, value, updated_at, seq)
           SELECT a.id, j.value ->> 'key', j.value ->> 'value', j.value ->> 'at', a.seq
           FROM accounts a, json_each(?2) j WHERE a.id = ?1
           ON CONFLICT (account_id, key) DO UPDATE SET
             value = excluded.value, updated_at = excluded.updated_at, seq = excluded.seq
           WHERE excluded.updated_at >= records.updated_at`,
        ).bind(s.accountId, JSON.stringify(rows)),
      ]
    : [];
  const results = await env.DB.batch([
    ...write,
    env.DB.prepare("SELECT seq FROM accounts WHERE id = ?").bind(s.accountId),
    env.DB.prepare("SELECT key, value, updated_at FROM records WHERE account_id = ? AND seq > ?").bind(s.accountId, since),
  ]);
  const [account, records] = results.slice(-2) as [D1Result<{ seq: number }>, D1Result<{ key: string; value: string; updated_at: number }>];
  return Response.json({
    cursor: account.results[0]!.seq,
    changes: records.results.map((r) => ({ key: r.key, value: JSON.parse(r.value), at: r.updated_at })),
  });
}
