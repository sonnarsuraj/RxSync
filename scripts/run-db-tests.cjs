/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Runs the database tests (scripts/_db-test-list.cjs) one after another against the database in .env.
//   npm run test:db
// They create and delete throwaway stores/users, so this REFUSES the production project unless you set
// ALLOW_PROD_DB_TESTS=1 (each test can still be run on its own, as before: npm run test:split-roundoff, ...).
// CI runs this against the QA project only: .github/workflows/db-tests.yml.
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const files = require("./_db-test-list.cjs");
const { PROD_REF } = require("./_db-test-list.cjs");

const root = path.join(__dirname, "..");
const envFile = path.join(root, ".env");
if (!fs.existsSync(envFile)) {
  console.error("No .env: the database tests need SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY.");
  process.exit(1);
}
const env = fs.readFileSync(envFile, "utf8");
const missing = ["SUPABASE_DB_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"].filter(
  (k) => !new RegExp(`^${k}=.+`, "m").test(env),
);
if (missing.length) {
  console.error(`.env is missing: ${missing.join(", ")}`);
  process.exit(1);
}
if (env.includes(PROD_REF) && process.env.ALLOW_PROD_DB_TESTS !== "1") {
  console.error(`.env points at the PRODUCTION project (${PROD_REF}). These tests write throwaway stores and users.`);
  console.error("Point .env at the QA project, or set ALLOW_PROD_DB_TESTS=1 if you really mean production.");
  process.exit(1);
}

const { QA_STORES } = require("./_db-test-list.cjs");
const run = (args, timeout) => spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout });
const tailOf = (r) => ((r.stdout || "") + (r.stderr || "")).split("\n").slice(-20).join("\n");
const qaStore = path.join(__dirname, "qa", "store.cjs");

const failed = [];
for (const f of files) {
  const stores = QA_STORES[f] ?? [];
  let ready = true;
  for (const name of stores) {
    const up = run([qaStore, "up", name], 5 * 60_000);
    if (up.status !== 0) {
      ready = false;
      console.log(`SETUP FAILED  ${f}: qa store ${name}\n${tailOf(up)}`);
      break;
    }
  }
  try {
    if (!ready) {
      failed.push(f);
      continue;
    }
    const r = run([path.join(__dirname, f)], 5 * 60_000);
    const ok = r.status === 0;
    console.log(`${ok ? "PASS" : "FAIL"}  ${f}`);
    if (!ok) {
      failed.push(f);
      console.log(tailOf(r));
    }
  } finally {
    // Always remove the QA stores, also after a failed setup or test.
    for (const name of stores) {
      const down = run([qaStore, "down", name], 5 * 60_000);
      if (down.status !== 0) console.log(`TEARDOWN FAILED: qa store ${name} (run: node scripts/qa/store.cjs down ${name})\n${tailOf(down)}`);
    }
  }
}
console.log(`\n${files.length - failed.length}/${files.length} database test files passed.`);
process.exit(failed.length ? 1 : 0);
