import * as auth from "./auth";
import { saveDevice, saveReminders } from "./devices";
import { HttpError, type Env } from "./http";
import { sync } from "./sync";

type Open = (req: Request, env: Env) => Promise<Response>;
type Private = (req: Request, env: Env, s: auth.Session) => Promise<Response>;

const open: Record<string, Open> = {
  "GET /api/key": async (_req, env) => Response.json({ publicKey: env.VAPID_PUBLIC }),
  "POST /api/signup": auth.signup,
  "POST /api/login": auth.login,
  "POST /api/recover": auth.recover,
};

const signedIn: Record<string, Private> = {
  "GET /api/me": (_req, env, s) => auth.me(env, s),
  "POST /api/logout": (_req, env, s) => auth.logout(env, s),
  "POST /api/password": auth.changePassword,
  "DELETE /api/account": auth.deleteAccount,
  "POST /api/sync": sync,
  "PUT /api/device": saveDevice,
  "PUT /api/reminders": saveReminders,
};

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const name = `${req.method} ${url.pathname}`;

  const origin = req.headers.get("Origin");
  if (origin && origin !== url.origin) throw new HttpError(403, "yabanci-site");

  const openHandler = open[name];
  if (openHandler) return openHandler(req, env);

  const otherSession = /^DELETE \/api\/sessions\/([\w-]{43})$/.exec(name)?.[1];
  const handler: Private | undefined = otherSession ? (_req, e, s) => auth.closeOther(e, s, otherSession) : signedIn[name];
  if (!handler) throw new HttpError(404, "bulunamadi");

  const session = await auth.requireSession(req, env);
  const res = await handler(req, env, session);
  if (session.renewCookie && !res.headers.has("Set-Cookie")) res.headers.set("Set-Cookie", session.renewCookie);
  return res;
}

export async function handleApi(req: Request, env: Env): Promise<Response> {
  let res: Response;
  try {
    res = await route(req, env);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    res = e instanceof HttpError ? Response.json({ error: e.code }, { status: e.status }) : Response.json({ error: "sunucu" }, { status: 500 });
  }
  res.headers.set("Cache-Control", "no-store");
  return res;
}
