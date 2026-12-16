import { handleApi } from "../src/api";
import { fakeD1 } from "./fake-d1";

export const INVITE = "DAVET-KODU";
export const KEY_A = "a".repeat(43);
export const KEY_B = "b".repeat(43);
export const RECOVERY = "ABCDEFGHJKLMNPQRSTUV";

/** Her cagirani ayri bir tarayici gibi davranir: cerezi saklar, geri yollar. */
export function makeServer() {
  const DB = fakeD1();
  const env = { DB, VAPID_PUBLIC: "PUB", INVITE_CODE: INVITE } as any;
  let nextIp = 1;
  const browser = (ip = `10.0.0.${nextIp++}`) => {
    let cookie = "";
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await handleApi(
        new Request(`https://x.dev${path}`, {
          method,
          headers: { "CF-Connecting-IP": ip, ...(cookie ? { Cookie: cookie } : {}), ...headers },
          ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
        }),
        env,
      );
      const set = res.headers.get("Set-Cookie");
      if (set) cookie = set.split(";")[0]!;
      const data: any = res.status === 204 ? null : await res.json();
      return { status: res.status, data, cookie: set };
    };
    return {
      call,
      signup: (username: string, over = {}) => call("POST", "/api/signup", { invite: INVITE, username, key: KEY_A, recovery: RECOVERY, label: "iPhone", ...over }),
      login: (username: string, key = KEY_A) => call("POST", "/api/login", { username, key, label: "iPad" }),
      sync: (since: number, changes: any[] = []) => call("POST", "/api/sync", { since, changes }),
    };
  };
  return { DB, env, browser };
}

export const subscription = (n = 1) => ({ endpoint: `https://web.push.apple.com/${n}`, p256dh: "B".repeat(87), auth: "A".repeat(22) });
