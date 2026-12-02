/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Database test for migration 20261124120000 (store day in IST, locked document numbering, idempotent create_sale,
// return-vs-cancel guard). Everything runs in ONE transaction that is rolled back at the end: the migration is applied
// inside it and real bills are made through the RPCs as a real (impersonated) owner. Nothing is left behind.
//
// Needs .env (SUPABASE_DB_URL). Run from the project root:   npm run test:store-day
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

const MIGRATION = "supabase/migrations/20261124120000_store_day_and_safe_numbering.sql";
const CREATE_SALE_SIG = "public.create_sale(bigint, jsonb, bigint, numeric, public.payment_mode, numeric, text, text, text, text, numeric, boolean, uuid)";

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
  const asOwner = async (fn) => {
    await pg.query("reset role");
    try {
      return await fn();
    } finally {
      await pg.query("set local role authenticated");
    }
  };
  const n = (v) => Number(v);

  try {
    await pg.query("begin");
    await pg.query(fs.readFileSync(path.join(root, MIGRATION), "utf8"));
    // Later migration that redefines create_sale (counter rate): replay it too, so this tests the live body.
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202120000_create_sale_rate_override.sql"), "utf8"));
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202130000_edit_sale_rate_override.sql"), "utf8"));
    // 20261202140000 (Return to Supplier) redefines next_daily_doc_number (adds SRET-). Where its tables already exist
    // (live), re-run just that function so the replay above doesn't leave the older body; elsewhere replay it whole.
    const sret = fs.readFileSync(path.join(root, "supabase/migrations/20261202140000_supplier_returns.sql"), "utf8");
    if ((await q("select to_regclass('public.supplier_returns') t"))[0].t) {
      const start = sret.indexOf("create or replace function private.next_daily_doc_number");
      const end = sret.indexOf("\n$$;", start);
      if (start < 0 || end < 0) throw new Error("next_daily_doc_number not found in 20261202140000");
      await pg.query(sret.slice(start, end + 4));
    } else {
      await pg.query(sret);
    }

    // ---- fixtures (as the table owner). Borrow an active owner of a store in good standing; all rolled back.
    const owner = (await q(
      `select p.id, p.store_id from profiles p join stores s on s.id = p.store_id
       where p.is_active and p.role = 'owner' and s.is_active and s.closed_at is null
         and s.subscription_status in ('active', 'trial')
       order by p.store_id limit 1`,
    ))[0];
    if (!owner) throw new Error("no active owner of a store in good standing to borrow");
    const uid = owner.id;
    const storeId = Number(owner.store_id);
    const today = (await q("select private.store_today()::text d, (now() at time zone 'Asia/Kolkata')::date::text ist, to_char(private.store_today(), 'YYYYMMDD') ymd"))[0];
    check("store_today() is the India calendar date", today.d === today.ist, JSON.stringify(today));

    const medId = Number((await q("insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'Store Day Test Tab',100,5,'tablet',10) returning id", [storeId]))[0].id);
    const batch = async (no, expirySql, qty = 500) =>
      Number((await q(`insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,$3, ${expirySql}, $4, 120, 60) returning id`, [storeId, medId, no, qty]))[0].id);
    const good = await batch("SDT-GOOD", "private.store_today() + 400");
    const expiredYesterday = await batch("SDT-EXP", "private.store_today() - 1");
    const expiresToday = await batch("SDT-TODAY", "private.store_today()");
    const custId = Number((await q("insert into customers(store_id, name, credit_limit) values ($1,'Store Day Cust', 100000) returning id", [storeId]))[0].id);
    const supplierId = Number((await q("insert into suppliers(store_id, name) values ($1,'Store Day Supplier') returning id", [storeId]))[0].id);

    await pg.query("set local role authenticated");
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
    await pg.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);

    const items = (batchId, qty = 1) => JSON.stringify([{ medicine_id: medId, batch_id: batchId, quantity: qty, free_quantity: 0, discount_percent: 0 }]);
    const sale = async (batchId, opts = {}) =>
      Number((await q(
        `select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_customer_id => $3, p_payment_mode => $4::public.payment_mode,
                p_amount_paid => $5, p_client_request_id => $6::uuid) as id`,
        [storeId, items(batchId, opts.qty ?? 1), opts.customer ?? null, opts.mode ?? "cash", opts.paid ?? 100, opts.rid ?? null],
      ))[0].id);
    const saleRow = async (id) => (await q("select sale_number, client_request_id, total from sales where id=$1", [id]))[0];
    const stockOf = async (id) => n((await asOwner(() => q("select quantity_on_hand from medicine_batches where id=$1", [id])))[0].quantity_on_hand);

    // ---- 1. expiry on the India day
    let r = await fails(`select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 100)`, [storeId, items(expiredYesterday)], /has expired/);
    check("a batch that expired yesterday (India day) cannot be sold", r.failed && r.matched, r.message);
    const sToday = await sale(expiresToday);
    check("a batch expiring today can still be sold today", sToday > 0);

    // ---- 2. numbering: India date, sequential, skips a taken number
    const prefix = `INV-${today.ymd}-`;
    const first = (await saleRow(sToday)).sale_number;
    check("invoice number carries the India date", first.startsWith(prefix), first);
    const s2 = await sale(good);
    const second = (await saleRow(s2)).sale_number;
    check("next invoice number is the next in sequence", n(second.slice(prefix.length)) === n(first.slice(prefix.length)) + 1, `${first} -> ${second}`);

    // Plant the number the counter would hand out next on a bill dated before today's India day: the count no
    // longer covers it, so the old count(*)+1 would collide. The generator must skip it.
    const nextSuffix = n(second.slice(prefix.length)) + 1;
    const planted = `${prefix}${String(nextSuffix).padStart(4, "0")}`;
    await asOwner(() => q(
      `insert into sales(store_id, sale_number, user_id, sale_date, subtotal, cgst_amount, sgst_amount, total, amount_paid, payment_mode, status)
       values ($1, $2, $3, (private.store_today()::timestamp at time zone 'Asia/Kolkata') - interval '1 hour', 0, 0, 0, 0, 0, 'cash', 'completed')`,
      [storeId, planted, uid],
    ));
    const s3 = await sale(good);
    const third = (await saleRow(s3)).sale_number;
    check("a number that is already taken is skipped instead of failing the bill", third === `${prefix}${String(nextSuffix + 1).padStart(4, "0")}`, `${planted} planted, got ${third}`);

    // ---- 3. idempotent checkout
    const rid = randomUUID();
    const stockBefore = await stockOf(good);
    const ledgerBefore = n((await q("select coalesce(sum(amount),0) s from customer_credit_transactions where customer_id=$1", [custId]))[0].s);
    const a = await sale(good, { qty: 2, customer: custId, mode: "credit", paid: 0, rid });
    const b = await sale(good, { qty: 2, customer: custId, mode: "credit", paid: 0, rid });
    const rows = n((await q("select count(*) c from sales where store_id=$1 and client_request_id=$2", [storeId, rid]))[0].c);
    const ledgerAfter = n((await q("select coalesce(sum(amount),0) s from customer_credit_transactions where customer_id=$1", [custId]))[0].s);
    check("same request id twice returns the same sale", a === b && rows === 1, JSON.stringify({ a, b, rows }));
    check("the retry does not deduct stock again", (await stockOf(good)) === stockBefore - 2);
    check("the retry does not charge udhaar again", Math.abs(ledgerAfter - ledgerBefore - 200) < 0.011, `${ledgerBefore} -> ${ledgerAfter}`);
    check("the request id is stored by create_sale itself", (await saleRow(a)).client_request_id === rid);
    const c = await sale(good, { rid: randomUUID() });
    check("a different request id makes a new sale", c !== a);

    // ---- 4. sale return numbering + return-vs-cancel guard
    const lineId = Number((await q("select id from sale_items where sale_id=$1", [s2]))[0].id);
    const retId = Number((await q("select public.create_sale_return($1, $2, $3::jsonb, 'test') id", [storeId, s2, JSON.stringify([{ sale_item_id: lineId, quantity: 1 }])]))[0].id);
    const retNo = (await q("select return_number from sale_returns where id=$1", [retId]))[0].return_number;
    check("credit note number carries the India date", retNo.startsWith(`RET-${today.ymd}-`), retNo);

    await q("select public.cancel_sale($1, $2, 'test cancel')", [storeId, s3]);
    const s3Line = Number((await q("select id from sale_items where sale_id=$1", [s3]))[0].id);
    r = await fails("select public.create_sale_return($1, $2, $3::jsonb, 'test')", [storeId, s3, JSON.stringify([{ sale_item_id: s3Line, quantity: 1 }])], /cancelled or returned/);
    check("a cancelled bill cannot be returned", r.failed && r.matched, r.message);

    // ---- 5. purchase return numbering
    const purchaseId = Number((await q(
      "select public.create_purchase($1, $2, 'SDT-INV-1', $4::date, $3::jsonb, null, true) id",
      [storeId, supplierId, JSON.stringify([{ medicineId: medId, batchNo: "SDT-PUR", expiryDate: "2030-12-31", quantity: 10, freeQuantity: 0, mrp: 120, unitCost: 60, gstPercent: 5, discountPercent: 0, schemePercent: 0 }]), today.d],
    ))[0].id);
    const pItem = Number((await q("select id from purchase_items where purchase_id=$1", [purchaseId]))[0].id);
    const pretId = Number((await q("select public.create_purchase_return($1, $2, $3::jsonb, 'test') id", [storeId, purchaseId, JSON.stringify([{ purchase_item_id: pItem, quantity: 1 }])]))[0].id);
    const pretNo = (await q("select return_number from purchase_returns where id=$1", [pretId]))[0].return_number;
    check("debit note number carries the India date", pretNo.startsWith(`PRET-${today.ymd}-`), pretNo);

    // Past 9999 the suffix widens (lpad would truncate 10000 to '1000' and the skip loop would never end).
    await asOwner(() => q(
      "insert into purchase_returns(store_id, purchase_id, return_number, user_id) select $1, $2, 'SDT-BULK-' || g, $3 from generate_series(1, 9999) g",
      [storeId, purchaseId, uid],
    ));
    const wide = (await asOwner(() => q("select private.next_daily_doc_number('purchase_return', $1) v", [storeId])))[0].v;
    check("the 10,000th number of the day widens instead of truncating", /^PRET-\d{8}-\d{5,}$/.test(wide), wide);

    // ---- 6. edit_sale still runs (its expiry checks changed)
    const eLine = (await q("select id, quantity from sale_items where sale_id=$1", [c]))[0];
    // ::text: pg turns timestamptz into a JS Date and drops the microseconds the optimistic lock compares.
    const upd = (await q("select updated_at::text u from sales where id=$1", [c]))[0].u;
    const rev = (await q(
      "select public.edit_sale($1, $2, $3::timestamptz, $4::jsonb, 0, 200, 'qty fix') v",
      [storeId, c, upd, JSON.stringify([{ sale_item_id: Number(eLine.id), quantity: 2, free_quantity: 0, discount_percent: 0 }])],
    ))[0].v;
    check("edit_sale still works", n(rev) === 1, String(rev));

    // ---- 7. grants and overloads
    await pg.query("reset role");
    const overloads = n((await q("select count(*) c from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname='create_sale'"))[0].c);
    check("only one create_sale exists (no ambiguous overload)", overloads === 1, String(overloads));
    const priv = (await q(
      `select has_function_privilege('anon', $1, 'execute') anon_sale,
              has_function_privilege('authenticated', $1, 'execute') auth_sale,
              has_function_privilege('anon', 'public.create_sale_return(bigint,bigint,jsonb,text)', 'execute') anon_ret,
              has_function_privilege('anon', 'public.create_purchase_return(bigint,bigint,jsonb,text)', 'execute') anon_pret,
              has_function_privilege('authenticated', 'public.create_sale_return(bigint,bigint,jsonb,text)', 'execute') auth_ret,
              has_function_privilege('authenticated', 'private.next_daily_doc_number(text,bigint)', 'execute') auth_helper`,
      [CREATE_SALE_SIG],
    ))[0];
    check("anon cannot call create_sale / create_sale_return / create_purchase_return", !priv.anon_sale && !priv.anon_ret && !priv.anon_pret, JSON.stringify(priv));
    check("signed-in users can still call them", priv.auth_sale && priv.auth_ret, JSON.stringify(priv));
    check("the numbering helper is not callable by clients", !priv.auth_helper, JSON.stringify(priv));
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try { await pg.query("rollback"); } catch {}
    const left = n((await pg.query("select count(*) c from medicines where name = 'Store Day Test Tab'")).rows[0].c);
    console.log("rolled back; leftover test rows (expect 0):", left);
    if (left !== 0) fail++;
    await pg.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
