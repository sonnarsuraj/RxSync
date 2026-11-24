/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Real-concurrency test for create_sale (migration 20261124120000): several database connections bill the same
// store AT THE SAME TIME as its signed-in owner, the way two counters (or a counter and its own retry) do.
// Needs a QA store:  node scripts/qa/store.cjs up qa-conc  (state in .qa/qa-conc.json). Remove it afterwards
// (npm run test:db does both).   Run: npm run test:checkout-concurrency
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const root = process.cwd();
const { Client } = require(path.join(root, "node_modules", "pg"));

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
if (process.env.SUPABASE_DB_URL) env.SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
const QA = JSON.parse(fs.readFileSync(path.join(root, ".qa", "qa-conc.json"), "utf8"));

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};
const connect = async () => {
  const c = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  return c;
};
if (!/^[0-9a-f-]{36}$/i.test(QA.userId)) throw new Error("unexpected QA user id");
// One bill in its own transaction, as the QA owner. `onBilled` runs once create_sale has returned (its locks are
// held); `hold` then keeps the transaction open until released.
async function bill(c, items, rid, { onBilled, hold } = {}) {
  // One round trip for the session setup (QA.userId is checked to be a uuid above).
  await c.query(
    `begin; set local role authenticated;
     select set_config('request.jwt.claims', '{"sub":"${QA.userId}","role":"authenticated"}', true),
            set_config('request.jwt.claim.sub', '${QA.userId}', true);`,
  );
  try {
    const r = await c.query(
      "select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000, p_client_request_id => $3::uuid) id",
      [QA.storeId, items, rid],
    );
    if (onBilled) onBilled();
    if (hold) await hold;
    await c.query("commit");
    return { id: Number(r.rows[0].id) };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    return { error: e.message };
  }
}

(async () => {
  const admin = await connect();
  const conns = [];
  try {
    // Our own sellable item in the QA store (OTC, price within MRP, plenty of stock); removed with the store.
    const medicineId = Number((await admin.query(
      "insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'Concurrency Test Tab',50,5,'tablet',10) returning id",
      [QA.storeId],
    )).rows[0].id);
    const b = (await admin.query(
      "insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,'CONC-1', current_date + 400, 500, 60, 30) returning id, medicine_id",
      [QA.storeId, medicineId],
    )).rows[0];
    const items = JSON.stringify([{ medicine_id: Number(b.medicine_id), batch_id: Number(b.id), quantity: 1, free_quantity: 0, discount_percent: 0 }]);
    const stock = async () => Number((await admin.query("select quantity_on_hand q from medicine_batches where id=$1", [b.id])).rows[0].q);
    for (let i = 0; i < 10; i++) conns.push(await connect());

    // ---- 1. a retry that overlaps the first attempt (first one still running when the retry arrives)
    const rid = randomUUID();
    const before = await stock();
    const retryPid = Number((await conns[1].query("select pg_backend_pid() p")).rows[0].p);
    let release, billed;
    const hold = new Promise((r) => { release = r; });
    const billedP = new Promise((r) => { billed = r; });
    const first = bill(conns[0], items, rid, { onBilled: billed, hold });
    const firstOutcome = await Promise.race([billedP.then(() => "billed"), first.then((r) => r)]);
    if (firstOutcome !== "billed") throw new Error("first attempt failed: " + JSON.stringify(firstOutcome));
    // First attempt has billed and holds its locks (not committed). Start the retry and wait until the database
    // reports its backend blocked on a lock, then make sure it has not returned.
    let retryDone = false;
    const retry = bill(conns[1], items, rid).then((r) => { retryDone = true; return r; });
    let waiting = false;
    for (let i = 0; i < 40 && !waiting && !retryDone; i++) {
      await new Promise((r) => setTimeout(r, 250));
      waiting = (await admin.query("select wait_event_type = 'Lock' w from pg_stat_activity where pid = $1", [retryPid])).rows[0]?.w === true;
    }
    check("the overlapping retry waits (blocked on a lock) instead of billing", waiting && !retryDone, JSON.stringify({ waiting, retryDone }));
    release();
    const [a, r2] = await Promise.all([first, retry]);
    const rows = Number((await admin.query("select count(*) c from sales where store_id=$1 and client_request_id=$2", [QA.storeId, rid])).rows[0].c);
    check("…then gets the same sale back", !a.error && !r2.error && a.id === r2.id && rows === 1, JSON.stringify({ a, r2, rows }));
    check("…and stock is deducted once", (await stock()) === before - 1);

    // ---- 2. ten counters bill at the same moment with different requests
    const results = await Promise.all(conns.map((c) => bill(c, items, randomUUID())));
    const errors = results.filter((r) => r.error);
    check("10 simultaneous bills all succeed (no duplicate-number failures)", errors.length === 0, JSON.stringify(errors.slice(0, 2)));
    const ids = results.filter((r) => r.id).map((r) => r.id);
    const nums = (await admin.query("select sale_number from sales where id = any($1::bigint[])", [ids])).rows.map((r) => r.sale_number);
    const today = (await admin.query("select to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYYMMDD') d")).rows[0].d;
    check("…with 10 distinct invoice numbers", new Set(nums).size === 10, JSON.stringify(nums));
    check("…all on today's India date", nums.length === 10 && nums.every((x) => x.startsWith(`INV-${today}-`)), JSON.stringify(nums));
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    for (const c of conns) await c.end().catch(() => {});
    await admin.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
