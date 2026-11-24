/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Database test for the assistant's per-user limit (migration 20261124130000). Runs in ONE transaction that is
// rolled back: the migration is applied inside it and an existing user is impersonated. Nothing is left behind.
//
// Needs .env (SUPABASE_DB_URL). Run from the project root:   npm run test:chat-limit
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const { Client } = require(path.join(root, "node_modules", "pg"));

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
if (process.env.SUPABASE_DB_URL) env.SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};

(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const q = async (sql, p) => (await pg.query(sql, p)).rows;
  const fails = async (sql, p) => {
    await pg.query("savepoint s");
    try {
      await pg.query(sql, p);
      await pg.query("release savepoint s");
      return { failed: false, message: "" };
    } catch (e) {
      await pg.query("rollback to savepoint s");
      return { failed: true, message: e.message };
    }
  };
  const consume = async () => (await q("select allowed, retry_at, date_trunc('hour', now()) + interval '1 hour' as next_hour from public.consume_chat_request()"))[0];
  const asUser = async (uid) => {
    await pg.query("set local role authenticated");
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
    await pg.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
  };

  try {
    await pg.query("begin");
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261124130000_chat_rate_limit.sql"), "utf8"));
    const users = (await q("select id from profiles where is_active order by id limit 2")).map((r) => r.id);
    if (users.length < 2) throw new Error("need two active profiles to borrow");

    // ---- hourly limit
    await asUser(users[0]);
    let allowed = 0;
    for (let i = 0; i < 40; i++) if ((await consume()).allowed) allowed++;
    check("the first 40 requests in an hour are allowed", allowed === 40, String(allowed));
    const blocked = await consume();
    check("the 41st request in the hour is refused", blocked.allowed === false, JSON.stringify(blocked));
    check("…and says when to come back (the next hour)", blocked.retry_at && new Date(blocked.retry_at).getTime() === new Date(blocked.next_hour).getTime(), JSON.stringify(blocked));

    // ---- another user is unaffected
    await pg.query("reset role");
    await asUser(users[1]);
    check("another user's allowance is separate", (await consume()).allowed === true);

    // ---- rolling daily limit: 199 earlier today spread over past hours + this one = 200
    await pg.query("reset role");
    await q("delete from public.chat_usage where user_id = $1", [users[1]]);
    await q(
      `insert into public.chat_usage(user_id, hour_start, requests)
       select $1, date_trunc('hour', now()) - (g || ' hours')::interval, case when g = 20 then 19 else 18 end
       from generate_series(1, 20) g where g in (1,2,3,4,5,6,7,8,9,10,20)`,
      [users[1]],
    );
    await asUser(users[1]);
    const lastOfDay = await consume();
    check("request number 200 of the last 24 hours is allowed", lastOfDay.allowed === true, JSON.stringify(lastOfDay));
    const overDay = await consume();
    await pg.query("reset role");
    const oldest = (await q("select date_trunc('hour', now()) - interval '20 hours' + interval '24 hours' as t"))[0].t;
    check("request 201 in 24 hours is refused until the oldest hour drops out", overDay.allowed === false && new Date(overDay.retry_at).getTime() === new Date(oldest).getTime(), JSON.stringify(overDay));

    // ---- no direct access
    await asUser(users[0]);
    let r = await fails("select * from public.chat_usage");
    check("a signed-in user cannot read chat_usage", r.failed, r.message);
    r = await fails("delete from public.chat_usage");
    check("a signed-in user cannot reset their own count", r.failed, r.message);
    await pg.query("reset role");
    const priv = (await q("select has_function_privilege('anon', 'public.consume_chat_request()', 'execute') a, has_function_privilege('authenticated', 'public.consume_chat_request()', 'execute') u"))[0];
    check("anon cannot call consume_chat_request; signed-in users can", !priv.a && priv.u, JSON.stringify(priv));
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try { await pg.query("rollback"); } catch {}
    // Everything above ran in the rolled-back transaction (borrowed users' real counters are untouched).
    console.log("rolled back");
    await pg.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
