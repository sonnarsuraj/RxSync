/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Database test for split payment + cash round-off (migration 20261022120000). Everything runs in ONE transaction
// that is rolled back at the end: the migration is applied inside it, real sales are created through create_sale as a
// real (impersonated) owner, and nothing is left behind — in the live database or anywhere else.
//
// Needs .env (SUPABASE_DB_URL). Run from the project root:   npm run test:split-roundoff
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const { Client } = require(path.join(root, "node_modules", "pg"));

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};

(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const q = async (sql, p) => (await pg.query(sql, p)).rows;
  // Runs a statement that is expected to fail, inside a savepoint so the surrounding transaction survives.
  const fails = async (sql, p, pattern) => {
    await pg.query("savepoint s");
    try {
      await pg.query(sql, p);
      await pg.query("release savepoint s");
      return { failed: false, message: "" };
    } catch (e) {
      await pg.query("rollback to savepoint s");
      return { failed: true, message: e.message, matched: pattern ? pattern.test(e.message) : true };
    }
  };

  // The Edit Bill / Edit Payment / Cancel functions are SECURITY DEFINER (they run as the table owner); run a
  // statement the same way, then go back to being the signed-in user.
  const asOwner = async (fn) => {
    await pg.query("reset role");
    try {
      return await fn();
    } finally {
      await pg.query("set local role authenticated");
    }
  };

  try {
    await pg.query("begin");
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261022120000_split_payment_and_round_off.sql"), "utf8"));
    // Then the later create_sale (adds p_client_request_id): replaying only the older file on a database that already
    // has the newer one would leave two overloads behind.
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261124120000_store_day_and_safe_numbering.sql"), "utf8"));
    // Later migration that redefines create_sale (counter rate): replay it too, so this tests the live body.
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202120000_create_sale_rate_override.sql"), "utf8"));
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202130000_edit_sale_rate_override.sql"), "utf8"));
    // Redefines sales_split_round_guard (round-off also resets when the bill amounts change): replay it too.
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202150000_round_off_reset_on_amount_change.sql"), "utf8"));

    // ---- fixtures (as the table owner, before impersonating)
    // Borrow an existing active owner and their store; everything created below is rolled back.
    // Must be a store in good standing: the billing gate refuses every write for a lapsed one.
    const owner = (await q(
      `select p.id, p.store_id from profiles p join stores s on s.id = p.store_id
       where p.is_active and p.role = 'owner' and s.is_active and s.closed_at is null
         and s.subscription_status in ('active', 'trial')
       order by p.store_id limit 1`,
    ))[0];
    if (!owner) throw new Error("no active owner profile to borrow for the test");
    const uid = owner.id;
    const storeId = Number(owner.store_id);
    const medId = Number((await q("insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'Test Tab',107.54,5,'tablet',10) returning id", [storeId]))[0].id);
    const batchId = Number((await q("insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,'B1', current_date + 400, 1000, 120, 80) returning id", [storeId, medId]))[0].id);
    const custId = Number((await q("insert into customers(store_id, name, credit_limit) values ($1,'Credit Cust', 5000) returning id", [storeId]))[0].id);

    await pg.query("set local role authenticated");
    await pg.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);

    const items = (qty) => JSON.stringify([{ medicine_id: medId, batch_id: batchId, quantity: qty, free_quantity: 0, discount_percent: 0 }]);
    const sale = async (qty, mode, paid, extra = {}) => {
      const id = Number((await q(
        `select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_customer_id => $3, p_payment_mode => $4::public.payment_mode,
                p_amount_paid => $5, p_cash_portion => $6, p_round_cash => $7) as id`,
        [storeId, items(qty), extra.customer ?? null, mode, paid, extra.cash ?? null, extra.round ?? false],
      ))[0].id);
      return (await q("select total, subtotal, cgst_amount, sgst_amount, round_off, amount_paid, cash_portion, payment_mode from sales where id=$1", [id]))[0];
    };
    const n = (v) => Number(v);

    // 5 x 107.54 = 537.70 inclusive of GST
    const exact = await sale(5, "cash", 537.7);
    check("cash bill without rounding keeps the exact paise", n(exact.total) === 537.7 && n(exact.round_off) === 0, JSON.stringify(exact));

    const rounded = await sale(5, "cash", 538, { round: true });
    check("cash bill rounds 537.70 up to 538 with round_off +0.30", n(rounded.total) === 538 && n(rounded.round_off) === 0.3, JSON.stringify(rounded));
    check("taxable + GST still equal the unrounded amount (rounding is not taxed)", Math.abs(n(rounded.subtotal) + n(rounded.cgst_amount) + n(rounded.sgst_amount) - 537.7) < 0.011, JSON.stringify(rounded));
    check("paid is recorded as the rounded bill", n(rounded.amount_paid) === 538);

    const cashTendered = await sale(5, "cash", 1000, { round: true });
    check("cash tendered above the bill is capped at the rounded bill", n(cashTendered.amount_paid) === 538, JSON.stringify(cashTendered));

    // 3 x 107.54 = 322.62 -> rounds DOWN to 323? no: 322.62 -> 323 (up). 4 x 107.54 = 430.16 -> 430 (down, -0.16)
    const down = await sale(4, "cash", 430, { round: true });
    check("430.16 rounds down to 430 with round_off -0.16", n(down.total) === 430 && n(down.round_off) === -0.16, JSON.stringify(down));

    const upiExact = await sale(5, "upi", 537.7, { round: true });
    check("UPI bill is never rounded, even when the counter asks", n(upiExact.total) === 537.7 && n(upiExact.round_off) === 0, JSON.stringify(upiExact));

    const cardExact = await sale(5, "card", 537.7, { round: true });
    check("card bill is never rounded", n(cardExact.round_off) === 0);

    const partial = await sale(5, "cash", 500, { round: true, customer: custId });
    const ledger = await q("select sum(amount) s from customer_credit_transactions where customer_id=$1", [custId]);
    check("part-paid rounded cash bill: udhaar is the rounded total minus what was paid (38)", n(ledger[0].s) === 38 && n(partial.total) === 538, JSON.stringify([partial, ledger]));

    // ---- split payment
    const split = await sale(5, "upi", 537.7, { cash: 37.7 });
    check("split: UPI bill records the cash part", n(split.cash_portion) === 37.7 && split.payment_mode === "upi" && n(split.amount_paid) === 537.7, JSON.stringify(split));

    let r = await fails(`select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'cash', p_amount_paid => 537.7, p_cash_portion => 10)`, [storeId, items(5)], /UPI/i);
    check("split on a cash bill is refused", r.failed && r.matched, r.message);
    r = await fails(`select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => 537.7)`, [storeId, items(5)], /less than/i);
    check("split with cash = whole amount is refused (that is just a cash bill)", r.failed && r.matched, r.message);
    r = await fails(`select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => 0)`, [storeId, items(5)], /valid amount/i);
    check("split with zero cash is refused", r.failed && r.matched, r.message);
    r = await fails(`select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => -5)`, [storeId, items(5)], /valid amount/i);
    check("split with negative cash is refused", r.failed && r.matched, r.message);
    r = await fails(`select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => 'NaN'::numeric)`, [storeId, items(5)], /valid amount/i);
    check("split with NaN cash is refused", r.failed && r.matched, r.message);
    const capped = await sale(5, "upi", 9999, { cash: 100 });
    check("split paid above the bill is capped first, then the cash part is checked against it", n(capped.amount_paid) === 537.7 && n(capped.cash_portion) === 100, JSON.stringify(capped));

    // the table-level rule cannot be bypassed by writing the row directly
    const id1 = Number((await q("select id from sales where cash_portion = 37.7 limit 1"))[0].id);
    r = await fails("update sales set cash_portion = 600 where id = $1", [id1]);
    check("a signed-in user cannot change a bill's cash part through the API", r.failed && /bill amounts can only be changed/.test(r.message), r.message);
    r = await fails("update sales set round_off = 0.9 where id = $1", [id1]);
    check("a signed-in user cannot change a bill's round-off through the API", r.failed && /bill amounts can only be changed/.test(r.message), r.message);
    await asOwner(() => q("update sales set cash_portion = 600 where id = $1", [id1]));
    check("the guard trigger drops a cash part that is not smaller than the amount paid", (await q("select cash_portion from sales where id=$1", [id1]))[0].cash_portion === null);

    // ---- the guard trigger when a sale is edited later
    const s2 = Number((await q("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => 37.7) as id", [storeId, items(5)]))[0].id);
    await q("update sales set prescription_note = 'x' where id = $1", [s2]);
    check("an unrelated edit keeps the split", n((await q("select cash_portion from sales where id=$1", [s2]))[0].cash_portion) === 37.7);
    await asOwner(() => q("update sales set payment_mode = 'cash' where id = $1", [s2]));
    check("changing the payment mode drops the split", (await q("select cash_portion from sales where id=$1", [s2]))[0].cash_portion === null);

    const s3 = Number((await q("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => 37.7) as id", [storeId, items(5)]))[0].id);
    await asOwner(() => q("update sales set amount_paid = 500 where id = $1", [s3]));
    check("changing the amount paid drops the split", (await q("select cash_portion from sales where id=$1", [s3]))[0].cash_portion === null);

    const s4 = Number((await q("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'cash', p_amount_paid => 538, p_round_cash => true) as id", [storeId, items(5)]))[0].id);
    await q("update sales set prescription_note = 'y' where id = $1", [s4]);
    check("an unrelated edit keeps the round-off", n((await q("select round_off from sales where id=$1", [s4]))[0].round_off) === 0.3);
    await asOwner(() => q("update sales set total = 600 where id = $1", [s4]));
    check("a recalculated total (Edit Bill) starts the round-off again from 0", n((await q("select round_off from sales where id=$1", [s4]))[0].round_off) === 0);

    // ---- through the real Edit Payment function (the way an owner corrects a bill later)
    const s5 = Number((await q("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_payment_mode => 'upi', p_amount_paid => 537.7, p_cash_portion => 37.7) as id", [storeId, items(5)]))[0].id);
    const s5row = (await q("select updated_at::text as updated_at from sales where id=$1", [s5]))[0];
    await q("select public.update_sale_payment($1, $2, 'cash'::public.payment_mode, 537.7, null, 'customer paid all in cash', $3::timestamptz)", [s5, storeId, s5row.updated_at]);
    const s5after = (await q("select payment_mode, cash_portion, amount_paid from sales where id=$1", [s5]))[0];
    check("Edit Payment to plain cash clears the split and keeps the amount", s5after.payment_mode === "cash" && s5after.cash_portion === null && n(s5after.amount_paid) === 537.7, JSON.stringify(s5after));

    // ---- constraints and the old signature
    await pg.query("reset role");
    r = await fails("update sales set round_off = 1.5 where id = $1", [s4]);
    check("round-off of a rupee or more is refused by the table", r.failed && /sales_round_off_valid/.test(r.message), r.message);
    await pg.query("set local role authenticated");
    const old = await q("select count(*)::int n from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname='create_sale'");
    check("only one create_sale remains (no ambiguous overload)", old[0].n === 1, JSON.stringify(old));
    const anon = await q("select has_function_privilege('anon', 'public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean, uuid)', 'execute') as can");
    check("anonymous users cannot call create_sale", anon[0].can === false);
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try { await pg.query("rollback"); } catch {}
    const left = (await pg.query("select count(*)::int n from stores where name = 'SPLIT TEST STORE'")).rows[0].n;
    console.log("rolled back; leftover test stores (expect 0):", left);
    if (left !== 0) fail++;
    await pg.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
