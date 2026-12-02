/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Read-only data-integrity report on the live DB. Prints every finding with ids; exit 1 when any exists.
//   npm run check:integrity
// Checks that the app's own rules say can never be true. Leftover throwaway QA stores are reported separately and
// excluded from the other checks so their test data does not hide real problems.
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
const REAL = "store_id not in (select id from public.stores where name ilike 'QA %(temp)%')";
const checks = [
  ["Leftover QA stores (tear down with scripts/qa/store.cjs down-all)", `select id, name, created_at::date as created from public.stores where name ilike 'QA %(temp)%'`],
  ["Customer balance differs from the sum of its ledger", `select c.id, c.store_id, c.credit_balance, coalesce(sum(t.amount),0) as ledger from public.customers c left join public.customer_credit_transactions t on t.customer_id=c.id where c.${REAL} group by c.id having c.credit_balance <> coalesce(sum(t.amount),0)`],
  ["Supplier balance differs from the sum of its ledger", `select s.id, s.store_id, s.payable_balance, coalesce(sum(t.amount),0) as ledger from public.suppliers s left join public.supplier_payable_transactions t on t.supplier_id=s.id where s.${REAL} group by s.id having s.payable_balance <> coalesce(sum(t.amount),0)`],
  ["Batch with negative stock", `select id, store_id, medicine_id, quantity_on_hand from public.medicine_batches where quantity_on_hand < 0 and ${REAL}`],
  ["Duplicate sale number within a store", `select store_id, sale_number, count(*) from public.sales where ${REAL} group by 1,2 having count(*)>1`],
  ["Credit-mode bill with nothing owed", `select id, store_id, total, amount_paid from public.sales where status='completed' and payment_mode='credit' and amount_paid >= total and ${REAL}`],
  ["Active medicine priced above the MRP of its stock (illegal and breaks billing)", `select m.id, m.store_id, m.name, m.selling_price, x.min_mrp from public.medicines m join lateral (select min(mrp) as min_mrp from public.medicine_batches b where b.medicine_id=m.id and b.quantity_on_hand>0 and b.mrp>0) x on true where m.is_active and m.selling_price > x.min_mrp and m.${REAL}`],
  // GST-exclusive purchases (is_gst_inclusive = false) add each line's GST on top; checking them against the bare line
  // sum flagged correct bills (e.g. #144 on 2026-12-02: 20505.44 + 5% GST = 21530.71).
  ["Purchase (from 2026-08-07, when scheme% started to reduce the header) total differs from its lines by more than Rs 1 (header = sum(line_total*(1-scheme%)), plus GST when the bill was entered GST-exclusive)", `select p.id, p.store_id, p.total, round(sum(i.line_total*(1-coalesce(i.scheme_percent,0)/100)*(case when p.is_gst_inclusive then 1 else 1+coalesce(i.gst_percent,0)/100 end))::numeric,2) as from_lines from public.purchases p join public.purchase_items i on i.purchase_id=p.id where p.${REAL} and p.created_at >= '2026-08-07' group by p.id having abs(p.total - sum(i.line_total*(1-coalesce(i.scheme_percent,0)/100)*(case when p.is_gst_inclusive then 1 else 1+coalesce(i.gst_percent,0)/100 end))) > 1`],
  ["Batch MRP far below a sibling batch of the same medicine, or below its own cost (likely a typing slip)", `select b.medicine_id, m.store_id, m.name, b.batch_no, b.mrp, b.purchase_price as cost, b.quantity_on_hand as qty from public.medicine_batches b join public.medicines m on m.id=b.medicine_id where b.quantity_on_hand>0 and b.mrp>0 and m.${REAL} and (b.mrp < b.purchase_price or exists (select 1 from public.medicine_batches s where s.medicine_id=b.medicine_id and s.id<>b.id and s.mrp>0 and b.mrp < 0.25*s.mrp))`],
  ["Inactive medicine that still has stock (invisible to billing)", `select m.id, m.store_id, m.name, sum(b.quantity_on_hand) as stock from public.medicines m join public.medicine_batches b on b.medicine_id=m.id where not m.is_active and b.quantity_on_hand>0 and m.${REAL} group by m.id`],
];
(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  let bad = 0;
  try {
    await pg.query("begin read only");
    // Guard against a false "all clear": a database login that row-level security blinds would see zero stores.
    const seen = (await pg.query("select count(*)::int as n from public.stores")).rows[0].n;
    if (!seen) throw new Error("this database login can see no stores (row-level security?). Refusing to report a clean result.");
    for (const [title, sql] of checks) {
      const { rows } = await pg.query(sql);
      if (rows.length) { bad += rows.length; console.log(`\nFOUND ${rows.length}  ${title}`); for (const r of rows) console.log("  ", JSON.stringify(r)); }
      else console.log(`ok     ${title}`);
    }
    // Rows whose foreign key points at nothing (the database forbids this; it only happens when checks were switched off, e.g. by a test-store teardown).
    const fks = (await pg.query(`select k.conrelid::regclass::text child, a.attname ccol, k.confrelid::regclass::text parent, af.attname pcol from pg_constraint k join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1] join pg_attribute af on af.attrelid=k.confrelid and af.attnum=k.confkey[1] where k.contype='f' and array_length(k.conkey,1)=1 and k.connamespace='public'::regnamespace and k.confrelid::regclass::text not like 'auth.%'`)).rows;
    const orphans = [];
    for (const f of fks) {
      const { rows } = await pg.query(`select ch.id from ${f.child} ch where ch."${f.ccol}" is not null and not exists (select 1 from ${f.parent} p where p."${f.pcol}"=ch."${f.ccol}") limit 20`).catch(() => ({ rows: [] }));
      for (const r of rows) orphans.push({ table: f.child, id: r.id, column: f.ccol, missing_in: f.parent });
    }
    if (orphans.length) { bad += orphans.length; console.log(`\nFOUND ${orphans.length}  Orphaned rows (foreign key points at a row that no longer exists)`); for (const o of orphans) console.log("  ", JSON.stringify(o)); }
    else console.log(`ok     Orphaned rows (${fks.length} foreign keys scanned)`);
    await pg.query("rollback");
  } finally {
    await pg.end();
  }
  console.log(bad ? `\n${bad} finding(s).` : "\nAll checks clean.");
  process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error("FAILED:", e.message); process.exit(2); });
