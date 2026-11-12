/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Runs every pure-logic test (no database, no network): everything in scripts/test-*.cjs except the ones that talk to
// the live DB (listed below). Safe for CI.   npm run test:pure
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const NEEDS_DB = new Set([
  "test-accounts-actions.cjs", "test-checkout-split-roundoff.cjs", "test-customers-plus.cjs",
  "test-device-sessions.cjs", "test-opening-actions.cjs", "test-split-roundoff.cjs",
]);
const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /^test-.*\.cjs$/.test(f) && !NEEDS_DB.has(f)).sort();
const failed = [];
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.join(dir, ".."), encoding: "utf8" });
  const ok = r.status === 0;
  console.log(`${ok ? "PASS" : "FAIL"}  ${f}`);
  if (!ok) { failed.push(f); console.log((r.stdout + r.stderr).split("\n").slice(-12).join("\n")); }
}
console.log(`\n${files.length - failed.length}/${files.length} test files passed.`);
process.exit(failed.length ? 1 : 0);
