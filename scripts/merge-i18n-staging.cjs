/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Merges i18n-staging/*.json into messages/{en,hi,mr}.json. Each staging file looks like
//   { "MyNamespace": { "en": {"key": "text"}, "hi": {...}, "mr": {...} } }
// Safe to run repeatedly and from several agents at once (lock file); existing keys of a namespace are overwritten,
// other namespaces untouched. Missing hi/mr keys fall back to the English text so the UI never shows a raw key.
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const lock = path.join(root, ".qa", "i18n.lock");
fs.mkdirSync(path.join(root, ".qa"), { recursive: true });
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
let got = false;
for (let i = 0; i < 100 && !got; i++) {
  try { fs.writeFileSync(lock, String(process.pid), { flag: "wx" }); got = true; } catch { sleep(200); }
}
if (!got) { try { fs.unlinkSync(lock); } catch {} fs.writeFileSync(lock, String(process.pid)); }
try {
  const dir = path.join(root, "i18n-staging");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  const langs = ["en", "hi", "mr"];
  const msgs = Object.fromEntries(langs.map((l) => {
    const raw = fs.readFileSync(path.join(root, "messages", `${l}.json`), "utf8");
    return [l, { raw, json: JSON.parse(raw) }];
  }));
  let n = 0;
  for (const f of files) {
    const staged = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const [ns, byLang] of Object.entries(staged)) {
      const en = byLang.en || {};
      for (const l of langs) {
        const src = byLang[l] || {};
        const merged = { ...(msgs[l].json[ns] || {}) };
        for (const k of Object.keys(en)) merged[k] = src[k] ?? en[k];
        for (const k of Object.keys(src)) if (!(k in en)) merged[k] = src[k];
        msgs[l].json[ns] = merged;
      }
      n++;
    }
  }
  for (const l of langs) {
    const { raw, json } = msgs[l];
    fs.writeFileSync(path.join(root, "messages", `${l}.json`), JSON.stringify(json, null, 2) + (raw.endsWith("\n") ? "\n" : ""));
  }
  console.log(`merged ${n} namespace(s) from ${files.length} staging file(s)`);
} finally {
  try { fs.unlinkSync(lock); } catch {}
}
