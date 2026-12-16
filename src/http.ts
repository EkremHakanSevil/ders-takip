export interface Env {
  DB: D1Database;
  VAPID_PUBLIC: string;
  VAPID_PRIVATE: string;
  VAPID_SUBJECT: string;
  INVITE_CODE?: string;
}

/** Istemciye gosterilecek hata. Kod, ekrandaki metni secmek icindir. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

export const bad = (code = "gecersiz") => new HttpError(400, code);

export const noContent = (headers?: HeadersInit) => new Response(null, { status: 204, ...(headers ? { headers } : {}) });

const MAX_BODY = 1_000_000;

export async function readJson(req: Request): Promise<any> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw bad("cok-buyuk");
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object") return body;
  } catch {}
  throw bad();
}

export const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
