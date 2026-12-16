import { handleApi } from "./api";
import { cleanAttempts } from "./auth";
import { dispatchDue } from "./dispatch";
import type { Env } from "./http";
import { sendPush } from "./webpush";

export default {
  fetch: (req, env) => handleApi(req, env),

  async scheduled(_event, env) {
    const now = Date.now();
    const keys = { publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: env.VAPID_SUBJECT };
    await dispatchDue(env.DB, (sub, payload) => sendPush(sub, payload, keys, now), now);
    await cleanAttempts(env.DB, now);
  },
} satisfies ExportedHandler<Env>;
