/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Database test for the counter rate change (migration 20261202120000): create_sale's optional p_items[].unit_price.
// Runs in ONE transaction that is rolled back: the migration is applied inside it and real bills are made as a real
// (impersonated) owner of a store in good standing. Nothing is left behind.
//
// Needs .env (SUPABASE_DB_URL). Run from the project root:   npm run test:sale-rate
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
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202120000_create_sale_rate_override.sql"), "utf8"));
    await pg.query(fs.readFileSync(path.join(root, "supabase/migrations/20261202130000_edit_sale_rate_override.sql"), "utf8"));

    const owner = (await q(
      `select p.id, p.store_id from profiles p join stores s on s.id = p.store_id
       where p.is_active and p.role = 'owner' and s.is_active and s.closed_at is null
         and s.subscription_status in ('active', 'trial')
       order by p.store_id limit 1`,
    ))[0];
    if (!owner) throw new Error("no active owner of a store in good standing to borrow");
    const storeId = Number(owner.store_id);
    // Catalog price 100 (GST-inclusive, 5%), batch MRP 120.
    const medId = Number((await q("insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'Rate Test Tab',100,5,'tablet',10) returning id", [storeId]))[0].id);
    const batchId = Number((await q("insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,'RT-1', current_date + 400, 500, 120, 60) returning id", [storeId, medId]))[0].id);

    await pg.query("set local role authenticated");
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: owner.id, role: "authenticated" })]);
    await pg.query("select set_config('request.jwt.claim.sub', $1, true)", [owner.id]);

    const line = (extra) => JSON.stringify([{ medicine_id: medId, batch_id: batchId, quantity: 2, free_quantity: 0, discount_percent: 0, ...extra }]);
    const sell = async (extra) => {
      const id = Number((await q("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000) id", [storeId, line(extra)]))[0].id);
      const sale = (await q("select total, subtotal, cgst_amount, sgst_amount from sales where id=$1", [id]))[0];
      const item = (await q("select unit_price, mrp from sale_items where sale_id=$1", [id]))[0];
      return { sale, item };
    };

    let r = await sell({});
    check("no rate sent: the catalog price is used (as before)", n(r.item.unit_price) === 100 && n(r.sale.total) === 200, JSON.stringify(r));

    r = await sell({ unit_price: 90 });
    check("a lower rate is used for the line", n(r.item.unit_price) === 90 && n(r.sale.total) === 180, JSON.stringify(r));
    check("GST is back-calculated from the changed rate (5% inclusive)", Math.abs(n(r.sale.subtotal) + n(r.sale.cgst_amount) + n(r.sale.sgst_amount) - 180) < 0.011 && Math.abs(n(r.sale.subtotal) - 171.43) < 0.011, JSON.stringify(r.sale));

    r = await sell({ unit_price: 115.555 });
    check("a higher rate up to MRP is allowed, rounded to paise", n(r.item.unit_price) === 115.56, JSON.stringify(r.item));

    r = await sell({ unit_price: 120 });
    check("exactly MRP is allowed", n(r.item.unit_price) === 120);

    let f = await fails("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000)", [storeId, line({ unit_price: 120.01 })], /exceeds MRP/);
    check("a rate above the batch MRP is refused", f.failed && f.matched, f.message);
    f = await fails("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000)", [storeId, line({ unit_price: 0 })], /rate must be a positive amount/);
    check("a zero rate is refused (use Free qty instead)", f.failed && f.matched, f.message);
    f = await fails("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000)", [storeId, line({ unit_price: -5 })], /rate must be a positive amount/);
    check("a negative rate is refused", f.failed && f.matched, f.message);
    f = await fails("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000)", [storeId, line({ unit_price: "abc" })]);
    check("a non-number rate is refused", f.failed, f.message);

    r = await sell({ unit_price: null });
    check("a null rate means the catalog price", n(r.item.unit_price) === 100, JSON.stringify(r.item));
    r = await sell({ unit_price: "" });
    check("an empty rate means the catalog price", n(r.item.unit_price) === 100, JSON.stringify(r.item));

    await pg.query("reset role");
    const price = (await q("select selling_price from medicines where id=$1", [medId]))[0].selling_price;
    check("the medicine's own price is untouched", n(price) === 100, String(price));
    const stock = (await q("select quantity_on_hand from medicine_batches where id=$1", [batchId]))[0].quantity_on_hand;
    check("stock is deducted for exactly the 6 successful bills (6 × 2), none for the refused ones", n(stock) === 500 - 12, String(stock));

    // ---- Edit Bill (migration 20261202130000)
    await pg.query("set local role authenticated");
    const billId = Number((await q("select public.create_sale(p_store_id => $1, p_items => $2::jsonb, p_amount_paid => 1000) id", [storeId, line({})]))[0].id);
    const lineOf = async (id) => (await q("select id, unit_price from sale_items where sale_id=$1 order by id", [id]));
    const updatedAt = async (id) => (await q("select updated_at::text u from sales where id=$1", [id]))[0].u;
    const edit = (id, items, upd, paid = 0) =>
      q("select public.edit_sale($1, $2, $3::timestamptz, $4::jsonb, 0, $5, 'rate fix') v", [storeId, id, upd, JSON.stringify(items), paid]);
    let [l1] = await lineOf(billId);
    await edit(billId, [{ sale_item_id: Number(l1.id), quantity: 2, free_quantity: 0, discount_percent: 0, unit_price: 95 }], await updatedAt(billId), 190);
    [l1] = await lineOf(billId);
    const billAfter = (await q("select total from sales where id=$1", [billId]))[0];
    check("Edit Bill: a rate-only change on an existing line is saved", n(l1.unit_price) === 95 && n(billAfter.total) === 190, JSON.stringify([l1, billAfter]));
    const rev = (await q("select changes from sale_revisions where sale_id=$1 order by revision_no desc limit 1", [billId]))[0];
    const ch = (rev?.changes ?? [])[0] ?? {};
    check("Edit Bill: the history records old and new rate", n(ch.old_price) === 100 && n(ch.new_price) === 95, JSON.stringify(ch));
    f = await fails("select public.edit_sale($1, $2, $3::timestamptz, $4::jsonb, 0, 0, 'too high') v", [storeId, billId, await updatedAt(billId), JSON.stringify([{ sale_item_id: Number(l1.id), quantity: 2, free_quantity: 0, discount_percent: 0, unit_price: 120.5 }])], /exceeds MRP/);
    check("Edit Bill: a rate above the line's MRP is refused", f.failed && f.matched, f.message);
    f = await fails("select public.edit_sale($1, $2, $3::timestamptz, $4::jsonb, 0, 0, 'zero') v", [storeId, billId, await updatedAt(billId), JSON.stringify([{ sale_item_id: Number(l1.id), quantity: 2, free_quantity: 0, discount_percent: 0, unit_price: 0 }])], /rate must be a positive amount/);
    check("Edit Bill: a zero rate is refused", f.failed && f.matched, f.message);
    await edit(billId, [
      { sale_item_id: Number(l1.id), quantity: 2, free_quantity: 0, discount_percent: 0 },
      { medicine_id: medId, batch_id: batchId, quantity: 1, free_quantity: 0, discount_percent: 0, unit_price: 80 },
    ], await updatedAt(billId), 270);
    const lines = await lineOf(billId);
    check("Edit Bill: without a rate an existing line keeps its (edited) price", n(lines[0].unit_price) === 95, JSON.stringify(lines));
    check("Edit Bill: a new line can be added at a changed rate", lines.length === 2 && n(lines[1].unit_price) === 80, JSON.stringify(lines));
    await pg.query("reset role");
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try { await pg.query("rollback"); } catch {}
    const left = n((await pg.query("select count(*) c from medicines where name = 'Rate Test Tab'")).rows[0].c);
    console.log("rolled back; leftover test rows (expect 0):", left);
    if (left !== 0) fail++;
    await pg.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
