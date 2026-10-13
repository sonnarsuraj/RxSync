/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Exercises public.claim_session (device limits, takeover, stale slots, staff rules, the
// new_device flag) and the revoke helpers against the database in SUPABASE_DB_URL.
//
// Everything runs inside ONE transaction that is always rolled back, so nothing persists:
// it uses a real owner profile, flips that store's plan_term inside the transaction, and
// creates a throw-away staff user if the database has none.
//
// Run from the project root:   npm run test:sessions
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const { Client } = require(path.join(root, "node_modules", "pg"));

const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, ".env"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let pass = 0;
let fail = 0;
const check = (name, ok, extra = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};

(async () => {
  const c = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query("begin");
    const owner = (await c.query("select p.id, p.store_id from public.profiles p where p.role='owner' and p.store_id is not null limit 1")).rows[0];
    let staff = (await c.query("select p.id, p.store_id from public.profiles p where p.role in ('staff','pharmacist','accountant') limit 1")).rows[0];
    if (!staff) {
      try {
        const sid = "00000000-0000-4000-9000-000000000001";
        await c.query("savepoint mk");
        await c.query("insert into auth.users (id, instance_id, aud, role, email) values ($1,'00000000-0000-0000-0000-000000000000','authenticated','authenticated','tmp-staff@example.invalid')", [sid]);
        await c.query("insert into public.profiles (id, store_id, role, full_name, is_active) values ($1,$2,'staff','Tmp Staff',true) on conflict (id) do update set store_id=excluded.store_id, role='staff'", [sid, owner.store_id]);
        staff = { id: sid, store_id: owner.store_id };
      } catch (e) {
        console.log("could not create temp staff:", e.message);
        await c.query("rollback to mk");
      }
    }

    const as = async (uid) => {
      await c.query("reset role");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
    };
    const asAdmin = async () => {
      await c.query("reset role");
      await c.query("set local role service_role");
    };
    const claim = async (sid, cls, force = false, label = "T" + sid) =>
      (await c.query("select public.claim_session($1,$2,$3,$4) as r", [uuid(sid), cls, label, force])).rows[0].r;

    // ---- 12-month owner: 2 desktop + 1 mobile
    await asAdmin();
    await c.query("update public.stores set plan='pro', subscription_status='active', plan_term='12m' where id=$1", [owner.store_id]);
    // The owner may be a real person with live sessions right now; clear them INSIDE this
    // (always rolled back) transaction so they can't count against the limits being tested.
    await c.query("delete from public.user_sessions where user_id=$1", [owner.id]);
    await as(owner.id);
    let r = await claim(1, "desktop", false, "Chrome on Windows");
    check("12m: desktop #1 ok", r.status === "ok", JSON.stringify(r));
    check("first-ever session is not flagged as a new device", r.new_device === false, JSON.stringify(r));
    r = await claim(2, "desktop", false, "Chrome on Windows");
    check("12m: desktop #2 ok", r.status === "ok", JSON.stringify(r));
    // now() is frozen inside a transaction, so make "oldest" unambiguous: #1 was seen longest ago.
    await asAdmin();
    await c.query("update public.user_sessions set last_seen_at = now() - interval '2 minutes' where id=$1", [uuid(1)]);
    await as(owner.id);
    r = await claim(3, "desktop", false, "Chrome on Windows");
    check("12m: desktop #3 -> conflict (limit 2)", r.status === "conflict" && r.limit === 2, JSON.stringify(r));
    check("12m: conflict lists exactly 1 session to end", r.sessions?.length === 1, JSON.stringify(r));
    r = await claim(4, "mobile", false, "Chrome on Android");
    check("12m: mobile #1 ok (independent of desktops)", r.status === "ok", JSON.stringify(r));
    check("a never-seen browser/OS on an account with history IS a new device", r.new_device === true, JSON.stringify(r));
    r = await claim(5, "mobile", false, "Chrome on Android");
    check("12m: mobile #2 -> conflict (limit 1)", r.status === "conflict" && r.limit === 1, JSON.stringify(r));
    r = await claim(3, "desktop", true, "Chrome on Windows");
    check("12m: force desktop #3 -> ok", r.status === "ok", JSON.stringify(r));
    check("a browser/OS seen before is NOT a new device", r.new_device === false, JSON.stringify(r));
    r = await claim(1, "desktop");
    check("12m: oldest desktop (#1) got revoked", r.status === "revoked", JSON.stringify(r));
    check("12m: heartbeat of live #2 stays ok and is not 'new'", (await claim(2, "desktop")).new_device === undefined);

    // ---- 6m owner: 1 desktop + 1 mobile
    await asAdmin();
    await c.query("delete from public.user_sessions where user_id=$1", [owner.id]);
    await c.query("update public.stores set plan_term='6m' where id=$1", [owner.store_id]);
    await as(owner.id);
    check("6m: desktop #1 ok", (await claim(11, "desktop")).status === "ok");
    r = await claim(12, "desktop");
    check("6m: desktop #2 -> conflict (limit 1)", r.status === "conflict" && r.limit === 1, JSON.stringify(r));
    check("6m: mobile #1 ok alongside desktop", (await claim(13, "mobile")).status === "ok");
    check("6m: second mobile -> conflict", (await claim(14, "mobile")).status === "conflict");

    // ---- stale session frees its slot
    await asAdmin();
    await c.query("update public.user_sessions set last_seen_at = now() - interval '6 minutes' where id=$1", [uuid(11)]);
    await as(owner.id);
    check("6m: stale desktop no longer blocks a new one", (await claim(15, "desktop")).status === "ok");
    check("6m: stale device waking up must re-check -> conflict", (await claim(11, "desktop")).status === "conflict");

    // ---- staff
    if (staff) {
      await asAdmin();
      await c.query("update public.stores set plan='pro', subscription_status='active', plan_term='6m' where id=$1", [staff.store_id]);
      await as(staff.id);
      check("6m: staff login -> staff_not_allowed", (await claim(21, "desktop")).status === "staff_not_allowed");
      await asAdmin();
      await c.query("update public.stores set plan_term='12m' where id=$1", [staff.store_id]);
      await as(staff.id);
      check("12m: staff desktop ok", (await claim(22, "desktop")).status === "ok");
      check("12m: staff on a 2nd device (even phone) -> conflict", (await claim(23, "mobile")).status === "conflict");
    }

    // ---- no explicit package = full access
    await asAdmin();
    await c.query("delete from public.user_sessions where user_id=$1", [owner.id]);
    await c.query("update public.stores set plan_term=null where id=$1", [owner.store_id]);
    await as(owner.id);
    check("null package: 2 desktops allowed", (await claim(31, "desktop")).status === "ok" && (await claim(32, "desktop")).status === "ok");

    // ---- revoke helpers
    await c.query("select public.revoke_my_session($1, true)", [uuid(31)]);
    check("revoke_my_session -> that session reports revoked", (await claim(31, "desktop")).status === "revoked");
    await c.query("select public.revoke_my_other_sessions($1)", [uuid(32)]);
    check("revoke_my_other_sessions keeps the kept one", (await claim(32, "desktop")).status === "ok");

    // ---- RLS
    const seen = (await c.query("select count(*)::int n, count(*) filter (where user_id <> $1)::int others from public.user_sessions", [owner.id])).rows[0];
    check("RLS: user only sees own sessions", seen.others === 0, JSON.stringify(seen));
  } catch (e) {
    fail++;
    console.log("ERROR", e.message);
  } finally {
    await c.query("rollback").catch(() => {});
    const left = await c.query("select count(*)::int n from public.user_sessions where id::text like '00000000-0000-4000-8000-%'");
    console.log("rolled back; leftover test rows:", left.rows[0].n);
    await c.end();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
