/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Database test for Return to Supplier (migration 20261202140000). ONE transaction, rolled back at the end: the
// migration is applied inside it and returns are made through create_supplier_return as a real (impersonated) owner of
// a store in good standing. Nothing is left behind.
//
// Needs .env (SUPABASE_DB_URL). Run from the project root:   npm run test:supplier-return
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
  const n = (v) => Number(v);

  try {
    await pg.query("begin");
    // Replay the migration only where it isn't applied yet (a fresh QA database); on a live one test what is there.
    if (!(await q("select to_regclass('public.supplier_returns') t"))[0].t) {
      await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202140000_supplier_returns.sql"), "utf8"));
    }

    const owner = (await q(
      `select p.id, p.store_id from profiles p join stores s on s.id = p.store_id
       where p.is_active and p.role = 'owner' and s.is_active and s.closed_at is null
         and s.subscription_status in ('active', 'trial')
       order by p.store_id limit 1`,
    ))[0];
    if (!owner) throw new Error("no active owner of a store in good standing to borrow");
    const storeId = Number(owner.store_id);
    // Another store that has both batches and suppliers, so the cross-store checks really run.
    const otherStore = (await q("select s.id from stores s where s.id <> $1 and exists (select 1 from medicine_batches b where b.store_id = s.id) and exists (select 1 from suppliers x where x.store_id = s.id) order by s.id limit 1", [storeId]))[0];

    const supplierId = Number((await q("insert into suppliers(store_id, name) values ($1,'Return Test Distributor') returning id", [storeId]))[0].id);
    const medId = Number((await q("insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'Return Test Tab',100,5,'strip',10) returning id", [storeId]))[0].id);
    // Expired batch at cost 40 (GST-exclusive net cost), an opening-stock batch (never purchased) at cost 20.
    const expired = Number((await q("insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,'RT-EXP', current_date - 10, 10, 120, 40) returning id", [storeId, medId]))[0].id);
    const opening = Number((await q("insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,'RT-OPEN', current_date + 300, 8, 120, 20) returning id", [storeId, medId]))[0].id);
    const today = (await q("select to_char(private.store_today(), 'YYYYMMDD') d"))[0].d;
    const payable = async () => n((await q("select payable_balance from suppliers where id=$1", [supplierId]))[0].payable_balance);
    const stock = async (id) => n((await q("select quantity_on_hand from medicine_batches where id=$1", [id]))[0].quantity_on_hand);
    const before = await payable();

    await pg.query("set local role authenticated");
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: owner.id, role: "authenticated" })]);
    await pg.query("select set_config('request.jwt.claim.sub', $1, true)", [owner.id]);
    const ret = (items, supplier = supplierId) =>
      q("select public.create_supplier_return($1, $2, $3::jsonb, 'expiry return') id", [storeId, supplier, JSON.stringify(items)]);

    // ---- one return, two batches (one never purchased), default and explicit credit
    const id = Number((await ret([
      { batch_id: expired, quantity: 10, reason: "expired" },
      { batch_id: opening, quantity: 3, unit_credit: 18.5, reason: "non_moving" },
    ]))[0].id);
    const head = (await q("select return_number, total_credit, reason from supplier_returns where id=$1", [id]))[0];
    const lines = await q("select batch_id, quantity, unit_credit, credit_amount, reason from supplier_return_items where supplier_return_id=$1 order by id", [id]);
    check("default credit = net cost + GST (40 × 1.05 = 42.00 per unit)", n(lines[0].unit_credit) === 42 && n(lines[0].credit_amount) === 420, JSON.stringify(lines[0]));
    check("an explicit credit per unit is used (3 × 18.50)", n(lines[1].unit_credit) === 18.5 && n(lines[1].credit_amount) === 55.5, JSON.stringify(lines[1]));
    check("one credit note for the whole return (420 + 55.50)", n(head.total_credit) === 475.5, JSON.stringify(head));
    check("stock never bought through a purchase can be returned", (await stock(opening)) === 5);
    check("the expired batch is emptied", (await stock(expired)) === 0);
    check("numbered SRET-<India date>-NNNN", new RegExp(`^SRET-${today}-\\d{4}$`).test(head.return_number), head.return_number);
    check("reasons are kept per line", lines[0].reason === "expired" && lines[1].reason === "non_moving");
    await pg.query("reset role");
    check("the supplier's balance goes down by the credit (through the ledger)", Math.abs((await payable()) - (before - 475.5)) < 0.011, `${before} -> ${await payable()}`);
    const ledger = (await q("select type, amount, note, purchase_id from supplier_payable_transactions where supplier_id=$1 order by id desc limit 1", [supplierId]))[0];
    check("ledger row: adjustment, -475.50, named after the note, no purchase", ledger.type === "adjustment" && n(ledger.amount) === -475.5 && ledger.note === `Supplier return ${head.return_number}` && ledger.purchase_id === null, JSON.stringify(ledger));
    await pg.query("set local role authenticated");

    // ---- refusals
    let f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, JSON.stringify([{ batch_id: opening, quantity: 6 }])], /insufficient stock/);
    check("more than is in stock is refused", f.failed && f.matched, f.message);
    f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, JSON.stringify([{ batch_id: opening, quantity: 0 }])], /must be positive/);
    check("a zero quantity is refused", f.failed && f.matched, f.message);
    f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, JSON.stringify([{ batch_id: opening, quantity: 1, unit_credit: -1 }])], /zero or more/);
    check("a negative credit is refused", f.failed && f.matched, f.message);
    f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, JSON.stringify([{ batch_id: opening, quantity: 1, reason: "gift" }])], /unknown return reason/);
    check("an unknown reason is refused", f.failed && f.matched, f.message);
    f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, "[]"], /at least one item/);
    check("an empty return is refused", f.failed && f.matched, f.message);
    if (otherStore) {
      await pg.query("reset role");
      const foreignBatch = (await q("select id from medicine_batches where store_id=$1 limit 1", [otherStore.id]))[0];
      const foreignSupplier = (await q("select id from suppliers where store_id=$1 limit 1", [otherStore.id]))[0];
      await pg.query("set local role authenticated");
      if (foreignBatch) {
        f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, JSON.stringify([{ batch_id: Number(foreignBatch.id), quantity: 1 }])], /not found for this store/);
        check("another store's batch is refused", f.failed && f.matched, f.message);
      }
      if (foreignSupplier) {
        f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, Number(foreignSupplier.id), JSON.stringify([{ batch_id: opening, quantity: 1 }])], /supplier \d+ not found/);
        check("another store's supplier is refused", f.failed && f.matched, f.message);
      }
    }
    f = await fails("insert into supplier_returns(store_id, supplier_id, return_number, user_id) values ($1, $2, 'X', $3)", [storeId, supplierId, owner.id]);
    check("a signed-in user cannot write supplier_returns directly", f.failed, f.message);
    const visible = n((await q("select count(*) c from supplier_returns where id=$1", [id]))[0].c);
    check("a signed-in user can read their own store's return", visible === 1);

    // ---- audit trail
    await pg.query("reset role");
    const audit = (await q("select actor_id, details from audit_logs where action = 'supplier_return.created' and target_id = $1", [String(id)]))[0];
    check("an audit row records who made the return", !!audit && audit.actor_id === owner.id && audit.details.return_number === head.return_number && n(audit.details.total_credit) === 475.5, JSON.stringify(audit));

    // ---- merging a returned medicine into another still works (its return lines move with it)
    const twinId = Number((await q("insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'Return Test Tab Twin',100,5,'strip',10) returning id", [storeId]))[0].id);
    await pg.query("set local role authenticated");
    f = await fails("select public.merge_medicines($1, $2)", [medId, twinId]);
    check("a medicine with supplier-return lines can be merged", !f.failed, f.message);
    await pg.query("reset role");
    const moved = (await q("select count(*) filter (where medicine_id = $2) on_twin, count(*) total from supplier_return_items where supplier_return_id = $1", [id, twinId]))[0];
    check("its return lines now point at the medicine it was merged into", n(moved.on_twin) === 2 && n(moved.total) === 2, JSON.stringify(moved));
    await pg.query("set local role authenticated");

    // ---- roles and grants
    // As the table owner with no signed-in user (the guard rightly stops a user changing their OWN role).
    await pg.query("reset role");
    await pg.query("select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)");
    await q("update profiles set role='staff' where id=$1", [owner.id]);
    await pg.query("set local role authenticated");
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: owner.id, role: "authenticated" })]);
    await pg.query("select set_config('request.jwt.claim.sub', $1, true)", [owner.id]);
    f = await fails("select public.create_supplier_return($1, $2, $3::jsonb)", [storeId, supplierId, JSON.stringify([{ batch_id: opening, quantity: 1 }])], /not authorized/);
    check("a staff login cannot make a supplier return", f.failed && f.matched, f.message);
    await pg.query("reset role");
    const priv = (await q("select has_function_privilege('anon','public.create_supplier_return(bigint,bigint,jsonb,text)','execute') a, has_function_privilege('authenticated','public.create_supplier_return(bigint,bigint,jsonb,text)','execute') u, has_table_privilege('anon','public.supplier_returns','select') ar"))[0];
    check("anon can neither call it nor read the tables", !priv.a && !priv.ar && priv.u, JSON.stringify(priv));
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try { await pg.query("rollback"); } catch {}
    const left = n((await pg.query("select count(*) c from medicines where name = 'Return Test Tab'")).rows[0].c);
    console.log("rolled back; leftover test rows (expect 0):", left);
    if (left !== 0) fail++;
    await pg.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
