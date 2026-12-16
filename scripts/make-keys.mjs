// VAPID anahtar ciftini uretip .dev.vars dosyasina yazar. Anahtarlari ekrana basmaz.
import { existsSync, writeFileSync } from "node:fs";

const file = new URL("../.dev.vars", import.meta.url);
if (existsSync(file)) {
  console.log(".dev.vars zaten var, dokunulmadi.");
  process.exit(0);
}
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pub = Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url");
const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
writeFileSync(file, `VAPID_PUBLIC=${pub}\nVAPID_PRIVATE=${d}\n`);
console.log(".dev.vars yazildi.");
