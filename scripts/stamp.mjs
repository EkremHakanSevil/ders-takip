// public/ icindeki dosyalarin listesini ve surumunu public/shell.js'e yazar.
// Surum degisince telefonlar yeni dosyalari topluca indirir.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../public/", import.meta.url);
const skip = new Set(["shell.js", "sw.js", "_headers"]);
const files = readdirSync(fileURLToPath(root), { recursive: true })
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => /\.\w+$/.test(f) && !skip.has(f))
  .sort();

const hash = createHash("sha256");
for (const f of [...files, "sw.js"]) hash.update(f).update(readFileSync(new URL(f, root)));
const version = hash.digest("hex").slice(0, 12);

const urls = files.map((f) => (f === "index.html" ? "/" : `/${f}`));
writeFileSync(new URL("shell.js", root), `self.SHELL = ${JSON.stringify({ version, files: urls }, null, 2)};\n`);
console.log(`surum ${version}, ${urls.length} dosya`);
