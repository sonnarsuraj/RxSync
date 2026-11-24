/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// End-to-end test of the REAL checkout server action (lib/actions/billing.ts) for cash round-off and split payment,
// run as a real signed-in throwaway owner through PostgREST, so row-level security and the database functions apply
// exactly as in production. Only Next-specific modules are replaced by shims. Everything it creates (store, user,
// medicine, batch, sales) is deleted at the end.
//
// Needs .env (SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY)
// and migrations 20261022100000 + 20261022120000 + 20261124120000 applied.   Run: npm run test:checkout-split
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const req = (m) => require(path.join(root, "node_modules", m));
const ts = req("typescript");
const { createClient: mkClient } = req("@supabase/supabase-js");
const { Client } = req("pg");
const { randomUUID } = require("crypto");

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);

const state = { client: null, admin: null, profile: null };
const cache = new Map();
function load(rel) {
  const file = path.join(root, "src", rel);
  if (cache.has(file)) return cache.get(file).exports;
  const src = fs.readFileSync(file, "utf8").replace(/^"use server";?/m, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020", esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const localRequire = (id) => {
    if (id === "zod") return req("zod");
    if (id === "next/cache") return { revalidatePath: () => {} };
    // `after` only exists inside a real request: here the callback just runs (errors swallowed, like a failed background task).
    if (id === "next/server") return { after: (fn) => { Promise.resolve().then(fn).catch(() => {}); } };
    if (id === "@/lib/supabase/server") return { createClient: async () => state.client };
    if (id === "@/lib/supabase/admin") return { createAdminClient: () => state.admin };
    // Error-log reporting is server-only (imports "server-only"); a test run must not write to error_logs anyway.
    if (id === "@/lib/supabase/watched-fetch") return { reportUnmappedRpcError: () => {}, watchedFetch: fetch };
    if (id === "@/lib/auth/get-profile") return { getCurrentProfile: async () => state.profile, canEditInventory: () => true };
    if (id.startsWith("@/")) return load(id.slice(2) + ".ts");
    if (id.startsWith("./")) return load(path.join(path.dirname(rel), id).replace(/\\/g, "/") + ".ts");
    return require(id);
  };
  new Function("module", "exports", "require", js)(mod, mod.exports, localRequire);
  return mod.exports;
}

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};

(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const admin = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  state.admin = admin;
  const stamp = Date.now();
  const email = `e2e-owner-${stamp}@example.invalid`;
  const password = `Tmp-${stamp}-Aa1!`;
  let userId = null, storeId = null;
  const q = async (sql, p) => (await pg.query(sql, p)).rows;
  try {
    storeId = Number((await q("insert into stores(name) values ($1) returning id", ["E2E CHECKOUT STORE " + stamp]))[0].id);
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw new Error("createUser: " + created.error.message);
    userId = created.data.user.id;
    await q("insert into profiles(id, store_id, role, full_name, is_active) values ($1,$2,'owner','E2E Owner',true) on conflict (id) do update set store_id=excluded.store_id, role='owner', is_active=true", [userId, storeId]);
    const medId = Number((await q("insert into medicines(store_id, name, selling_price, gst_percent, unit_label, pack_size) values ($1,'E2E Tab',107.54,5,'tablet',10) returning id", [storeId]))[0].id);
    const batchId = Number((await q("insert into medicine_batches(store_id, medicine_id, batch_no, expiry_date, quantity_on_hand, mrp, purchase_price) values ($1,$2,'B1', current_date + 400, 1000, 120, 80) returning id", [storeId, medId]))[0].id);

    const anon = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    const signed = await anon.auth.signInWithPassword({ email, password });
    if (signed.error) throw new Error("signIn: " + signed.error.message);
    state.client = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${signed.data.session.access_token}` } },
    });
    state.profile = { id: userId, store_id: storeId, role: "owner", full_name: "E2E", is_active: true };

    const { checkout } = load("lib/actions/billing.ts");
    const { collectedByMode, paymentModeLabel } = load("lib/payment-split.ts");
    const items = (qty) => [{ medicineId: medId, batchId, quantity: qty, freeQuantity: 0, mrp: 0, discountPercent: 0 }];
    const row = async (id) => (await q("select id, total, round_off, amount_paid, cash_portion, payment_mode, subtotal, cgst_amount, sgst_amount from sales where id=$1", [id]))[0];
    const n = Number;
    const base = { customerId: null, discountAmount: 0 };

    // 1. cash bill, round-off on: 5 x 107.54 = 537.70 -> 538
    let r = await checkout({ ...base, items: items(5), paymentMode: "cash", amountPaid: 538, roundOff: true, requestId: randomUUID() });
    let s1 = r.saleId ? await row(r.saleId) : null;
    check("cash checkout with round-off: total 538, round_off +0.30, action reports 538", !r.error && r.actualTotal === 538 && s1 && n(s1.round_off) === 0.3 && n(s1.total) === 538, JSON.stringify([r, s1]));
    check("taxable + GST unchanged by rounding", s1 && Math.abs(n(s1.subtotal) + n(s1.cgst_amount) + n(s1.sgst_amount) - 537.7) < 0.011, JSON.stringify(s1));

    // 2. same, without the flag: exact paise
    r = await checkout({ ...base, items: items(5), paymentMode: "cash", amountPaid: 537.7, requestId: randomUUID() });
    const s2 = r.saleId ? await row(r.saleId) : null;
    check("cash checkout without the flag keeps the exact amount", !r.error && s2 && n(s2.total) === 537.7 && n(s2.round_off) === 0, JSON.stringify([r, s2]));

    // 3. UPI split
    r = await checkout({ ...base, items: items(5), paymentMode: "upi", amountPaid: 537.7, cashPortion: 37.7, roundOff: true, requestId: randomUUID() });
    const s3 = r.saleId ? await row(r.saleId) : null;
    check("UPI split: cash part recorded, no rounding even though the flag was sent", !r.error && s3 && n(s3.cash_portion) === 37.7 && n(s3.round_off) === 0 && n(s3.total) === 537.7 && s3.payment_mode === "upi", JSON.stringify([r, s3]));

    // 4. invalid splits
    r = await checkout({ ...base, items: items(5), paymentMode: "cash", amountPaid: 537.7, cashPortion: 10, requestId: randomUUID() });
    check("a cash portion on a cash bill is refused with invalidSplit", r.error === "invalidSplit", JSON.stringify(r));
    r = await checkout({ ...base, items: items(5), paymentMode: "upi", amountPaid: 537.7, cashPortion: 537.7, requestId: randomUUID() });
    check("a cash portion equal to the whole bill is refused", r.error === "invalidSplit", JSON.stringify(r));
    r = await checkout({ ...base, items: items(5), paymentMode: "upi", amountPaid: 537.7, cashPortion: -3, requestId: randomUUID() });
    check("a negative cash portion is refused by the action's own validation", r.error === "invalidInput", JSON.stringify(r));

    // 5. retry with the same request id returns the same sale (no second sale, no second round-off)
    const rid = randomUUID();
    const a = await checkout({ ...base, items: items(2), paymentMode: "cash", amountPaid: 215, roundOff: true, requestId: rid });
    const b = await checkout({ ...base, items: items(2), paymentMode: "cash", amountPaid: 215, roundOff: true, requestId: rid });
    const dup = await q("select count(*)::int n from sales where store_id=$1 and client_request_id=$2", [storeId, rid]);
    check("retrying the same request returns the same sale", !a.error && a.saleId === b.saleId && dup[0].n === 1, JSON.stringify([a, b, dup]));

    // 6. what Daily Collection / the dashboard would add up for these bills
    const all = await q("select total, amount_paid, payment_mode, cash_portion from sales where store_id=$1 and sale_number is not null order by id", [storeId]);
    const rowsOfInterest = all.filter((x) => n(x.total) === 538 || n(x.total) === 537.7);
    const sum = rowsOfInterest.reduce((acc, x) => { const c = collectedByMode(x); acc.cash += c.cash; acc.upi += c.upi; return acc; }, { cash: 0, upi: 0 });
    // bills: 538 cash, 537.70 cash, 537.70 split (37.70 cash + 500 UPI)
    check("collections: cash = 538 + 537.70 + 37.70, UPI = 500", Math.abs(sum.cash - (538 + 537.7 + 37.7)) < 0.011 && Math.abs(sum.upi - 500) < 0.011, JSON.stringify(sum));
    const splitRow = all.find((x) => n(x.cash_portion) === 37.7);
    check("a split bill reads 'cash + upi' in lists and exports", splitRow && paymentModeLabel(splitRow) === "cash + upi", JSON.stringify(splitRow));

    // 7. a signed-in user still cannot rewrite the split through the API
    const splitSaleId = (await q("select id from sales where store_id=$1 and cash_portion = 37.7 limit 1", [storeId]))[0].id;
    const t2 = await state.client.from("sales").update({ cash_portion: 500 }).eq("id", splitSaleId);
    check("API cannot rewrite a bill's cash part", !!t2.error && n((await q("select cash_portion from sales where id=$1", [splitSaleId]))[0].cash_portion) === 37.7, JSON.stringify(t2.error));
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try {
      if (storeId) {
        await pg.query("delete from customer_credit_transactions where store_id=$1", [storeId]);
        await pg.query("delete from sales where store_id=$1", [storeId]);
        await pg.query("delete from medicine_batches where store_id=$1", [storeId]);
        await pg.query("delete from medicines where store_id=$1", [storeId]);
        await pg.query("delete from audit_logs where store_id=$1", [storeId]);
      }
      if (userId) await pg.query("delete from profiles where id=$1", [userId]);
      if (storeId) await pg.query("delete from stores where id=$1", [storeId]);
      if (userId) await admin.auth.admin.deleteUser(userId);
      const left = (await pg.query("select (select count(*) from stores where name like 'E2E CHECKOUT%')::int s, (select count(*) from auth.users where email like 'e2e-owner-%@example.invalid')::int u")).rows[0];
      console.log("cleanup check (expect 0 / 0):", JSON.stringify(left));
      if (left.s !== 0 || left.u !== 0) fail++;
    } catch (e) {
      fail++;
      console.log("CLEANUP PROBLEM:", e.message);
    }
    await pg.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
})();
