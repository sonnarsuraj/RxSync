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
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const REAL = "store_id not in (select id from public.stores where name ilike 'QA %(temp)%')";
const checks = [
  ["Leftover QA stores (tear down with scripts/qa/store.cjs down-all)", `select id, name, created_at::date as created from public.stores where name ilike 'QA %(temp)%'`],
  ["Customer balance differs from the sum of its ledger", `select c.id, c.store_id, c.credit_balance, coalesce(sum(t.amount),0) as ledger from public.customers c left join public.customer_credit_transactions t on t.customer_id=c.id where c.${REAL} group by c.id having c.credit_balance <> coalesce(sum(t.amount),0)`],
  ["Supplier balance differs from the sum of its ledger", `select s.id, s.store_id, s.payable_balance, coalesce(sum(t.amount),0) as ledger from public.suppliers s left join public.supplier_payable_transactions t on t.supplier_id=s.id where s.${REAL} group by s.id having s.payable_balance <> coalesce(sum(t.amount),0)`],
  ["Batch with negative stock", `select id, store_id, medicine_id, quantity_on_hand from public.medicine_batches where quantity_on_hand < 0 and ${REAL}`],
  ["Duplicate sale number within a store", `select store_id, sale_number, count(*) from public.sales where ${REAL} group by 1,2 having count(*)>1`],
  ["Credit-mode bill with nothing owed", `select id, store_id, total, amount_paid from public.sales where status='completed' and payment_mode='credit' and amount_paid >= total and ${REAL}`],
  ["Active medicine priced above the MRP of its stock (illegal and breaks billing)", `select m.id, m.store_id, m.name, m.selling_price, x.min_mrp from public.medicines m join lateral (select min(mrp) as min_mrp from public.medicine_batches b where b.medicine_id=m.id and b.quantity_on_hand>0 and b.mrp>0) x on true where m.is_active and m.selling_price > x.min_mrp and m.${REAL}`],
  ["Inactive medicine that still has stock (invisible to billing)", `select m.id, m.store_id, m.name, sum(b.quantity_on_hand) as stock from public.medicines m join public.medicine_batches b on b.medicine_id=m.id where not m.is_active and b.quantity_on_hand>0 and m.${REAL} group by m.id`],
];
(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  let bad = 0;
  try {
    await pg.query("begin read only");
    for (const [title, sql] of checks) {
      const { rows } = await pg.query(sql);
      if (rows.length) { bad += rows.length; console.log(`\nFOUND ${rows.length}  ${title}`); for (const r of rows) console.log("  ", JSON.stringify(r)); }
      else console.log(`ok     ${title}`);
    }
    await pg.query("rollback");
  } finally {
    await pg.end();
  }
  console.log(bad ? `\n${bad} finding(s).` : "\nAll checks clean.");
  process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error("FAILED:", e.message); process.exit(2); });
