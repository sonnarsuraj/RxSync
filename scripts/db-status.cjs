/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Compares supabase/migrations/*.sql with supabase_migrations.schema_migrations on the live DB (read-only).
//   npm run db:status        exit 1 when a repo migration is not applied
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const { Client } = require(path.join(root, "node_modules", "pg"));
const env = Object.fromEntries(
  (fs.existsSync(path.join(root, ".env")) ? fs.readFileSync(path.join(root, ".env"), "utf8") : "").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
// Local runs read .env; CI has no .env and passes SUPABASE_DB_URL in the environment (use a READ-ONLY database role there).
if (process.env.SUPABASE_DB_URL) env.SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
(async () => {
  const files = fs.readdirSync(path.join(root, "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
  const repo = new Map(files.map((f) => [f.slice(0, 14), f]));
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  try {
    const { rows } = await pg.query("select version from supabase_migrations.schema_migrations");
    const live = new Set(rows.map((r) => r.version));
    const pending = [...repo].filter(([v]) => !live.has(v)).map(([, f]) => f).sort();
    const unknown = [...live].filter((v) => !repo.has(v)).sort();
    console.log(`repo migrations: ${repo.size} | applied on live DB: ${live.size}`);
    console.log(pending.length ? `NOT APPLIED (${pending.length}):\n  ${pending.join("\n  ")}` : "OK: every repo migration is applied.");
    if (unknown.length) console.log(`applied on the DB but with no file in the repo (${unknown.length}): ${unknown.join(", ")}`);
    process.exitCode = pending.length ? 1 : 0;
  } finally {
    await pg.end();
  }
})().catch((e) => { console.error("FAILED:", e.message); process.exit(2); });
