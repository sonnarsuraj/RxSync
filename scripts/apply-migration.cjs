/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Applies ONE supabase/migrations/*.sql file to the project database inside a transaction and records it in
// supabase_migrations.schema_migrations, exactly like the earlier hand-applied migrations.
//   node scripts/apply-migration.cjs supabase/migrations/20261022130000_whatever.sql [--dry-run]
// Safety: refuses files containing DROP TABLE/DROP COLUMN/TRUNCATE/DELETE FROM/ALTER ... DROP (additive only: the
// database is shared with live stores). Re-running an already recorded migration is a no-op.
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const { Client } = require(path.join(root, "node_modules", "pg"));
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
(async () => {
  const file = process.argv[2];
  const dry = process.argv.includes("--dry-run");
  if (!file) throw new Error("usage: node scripts/apply-migration.cjs <file.sql> [--dry-run]");
  const sql = fs.readFileSync(file, "utf8");
  const base = path.basename(file, ".sql");
  const m = base.match(/^(\d{14})_(.+)$/);
  if (!m) throw new Error("file name must be <14-digit version>_<name>.sql");
  const bare = sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  // A DELETE is fine when its WHERE comes anywhere before the statement's ";" (function bodies wrap it onto the
  // next line; the old same-line check refused 20261118120000 for that).
  const banned = [/drop\s+table/i, /drop\s+column/i, /truncate\s/i, /delete\s+from\s+(?![^;]*\bwhere\b)/i, /alter\s+table[^;]*\sdrop\s/i, /drop\s+schema/i];
  for (const re of banned) if (re.test(bare)) throw new Error(`refused: migration contains a destructive statement (${re})`);
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  try {
    const done = await pg.query("select 1 from supabase_migrations.schema_migrations where version=$1", [m[1]]);
    if (done.rowCount) { console.log("already applied:", base); return; }
    await pg.query("begin");
    await pg.query(sql);
    if (dry) { await pg.query("rollback"); console.log("dry run OK (rolled back):", base); return; }
    await pg.query("insert into supabase_migrations.schema_migrations(version, name) values ($1,$2)", [m[1], m[2]]);
    await pg.query("commit");
    console.log("applied:", base);
  } catch (e) {
    await pg.query("rollback").catch(() => {});
    console.error("FAILED:", e.message);
    process.exitCode = 1;
  } finally {
    await pg.end();
  }
})();
