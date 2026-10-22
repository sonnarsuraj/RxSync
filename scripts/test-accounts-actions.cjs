/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// DB + RLS + real server-action test for the Accounts pack (cash book, cheques, supplier credit days, GST/payables queries).
// Runs the REAL src/lib/actions/accounts.ts against the real database as signed-in QA owners (not service role).
// Needs two QA stores:  node scripts/qa/store.cjs up qa-c  and  up qa-c2  (state in .qa/qa-c.json, .qa/qa-c2.json). Remove them afterwards.
//   node scripts/test-accounts-actions.cjs
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const req = (m) => require(path.join(root, "node_modules", m));
const ts = req("typescript");
const { createClient: mkClient } = req("@supabase/supabase-js");
const { Client } = req("pg");

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const A = JSON.parse(fs.readFileSync(path.join(root, ".qa", "qa-c.json"), "utf8"));
const B = JSON.parse(fs.readFileSync(path.join(root, ".qa", "qa-c2.json"), "utf8"));

const state = { client: null, profile: null, audits: [] };
const cache = new Map();
function load(rel) {
  const file = path.join(root, "src", rel);
  if (cache.has(file)) return cache.get(file).exports;
  const src = fs.readFileSync(file, "utf8").replace(/^"use server";?/m, "").replace(/^import "server-only";?/m, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "commonjs", target: "es2020", esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod);
  const localRequire = (id) => {
    if (id === "zod") return req("zod");
    if (id === "next/cache") return { revalidatePath: () => {} };
    if (id === "server-only") return {};
    if (id === "@/lib/supabase/server") return { createClient: async () => state.client };
    if (id === "@/lib/auth/get-profile") return { getCurrentProfile: async () => state.profile };
    if (id === "@/lib/audit") return { logAuditEvent: async (a) => state.audits.push(a) };
    if (id.startsWith("@/")) return load(id.slice(2) + ".ts");
    if (id.startsWith("./")) return load(path.join(path.dirname(rel), id) + ".ts");
    return require(id);
  };
  new Function("module", "exports", "require", js)(mod, mod.exports, localRequire);
  return mod.exports;
}

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  -> " + extra}`); };
const signIn = async (u) => {
  const c = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw new Error("login " + error.message);
  return c;
};

(async () => {
  const cA = await signIn(A);
  const cB = await signIn(B);
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const setRole = async (role) => {
    await pg.query("begin");
    await pg.query("set local session_replication_role = replica");
    await pg.query("update profiles set role=$1 where id=$2", [role, A.userId]);
    await pg.query("commit");
  };
  const asA = (role = "owner") => { state.client = cA; state.profile = { id: A.userId, store_id: A.storeId, role }; };
  const asB = (role = "owner") => { state.client = cB; state.profile = { id: B.userId, store_id: B.storeId, role }; };

  const acts = load("lib/actions/accounts.ts");
  const cash = load("lib/cash-book.ts");
  const today = cash.todayIST();
  const yesterday = cash.shiftDay(today, -1);

  const cleanup = async () => {
    await pg.query("delete from sales where store_id=$1 and sale_number like 'ACC-T%'", [A.storeId]);
    await pg.query("delete from expenses where store_id=$1 and title in ('acc t','acc u')", [A.storeId]);
    await pg.query("delete from post_dated_cheques where store_id=$1", [A.storeId]);
    await pg.query("delete from cash_book_days where store_id=$1", [A.storeId]);
    await pg.query("delete from suppliers where store_id=$1 and name='Acc Test Supplier'", [A.storeId]);
  };
  await cleanup();
  try {
    const data0 = load("lib/accounts-data.ts");
    const base = (await data0.loadDayFigures(cA, A.storeId, yesterday)).figures;
    // ---------------------------------------------------------------- seed some cash movements for yesterday (IST) via pg
    const { rows: [admin] } = await pg.query("select id from auth.users where id = $1", [A.userId]);
    const ts0 = `${yesterday}T12:00:00+05:30`;
    await pg.query(
      `insert into sales (store_id, sale_number, sale_date, user_id, subtotal, cgst_amount, sgst_amount, total, payment_mode, amount_paid, status, cash_portion)
       values ($1,'ACC-T1',$2,$3,100,0,0,100,'cash',100,'completed',null),
              ($1,'ACC-T2',$2,$3,200,0,0,200,'upi',200,'completed',50),
              ($1,'ACC-T3',$2,$3,300,0,0,300,'card',300,'completed',null),
              ($1,'ACC-T4',$2,$3,400,0,0,400,'cash',400,'cancelled',null)`,
      [A.storeId, ts0, admin.id],
    );
    await pg.query(`insert into expenses (store_id, title, category, amount, payment_mode, expense_date, created_by) values ($1,'acc t','misc',30,'cash',$2,$3),($1,'acc u','misc',99,'upi',$2,$3)`, [A.storeId, ts0, admin.id]);

    // ---------------------------------------------------------------- cash book actions
    asA();
    const data = load("lib/accounts-data.ts");
    const { figures } = await data.loadDayFigures(cA, A.storeId, yesterday);
    ok("figures: cash sales = 100 + 50 split (cancelled/card excluded)", Math.abs(figures.cashSales - base.cashSales - 150) < 0.005, JSON.stringify(figures));
    ok("figures: only cash expenses", Math.abs(figures.cashExpenses - base.cashExpenses - 30) < 0.005, JSON.stringify(figures));

    const denom = { 500: 1, 100: 1, coins: 0 };
    let r = await acts.saveCashBookDay({ day: yesterday, openingFloat: 1000, includeUdhaar: false, denominations: denom, notes: "ok" });
    ok("owner saves a day", r.success === true, JSON.stringify(r));
    let { rows: [row] } = await pg.query("select * from cash_book_days where store_id=$1 and day=$2", [A.storeId, yesterday]);
    const wantExpected = Math.round((1000 + figures.cashSales - figures.cashRefunds - figures.cashExpenses) * 100) / 100;
    ok("expected computed on the server = float + cash sales - refunds - cash expenses", Number(row.expected_cash) === wantExpected, JSON.stringify(row));
    ok("counted from notes = 600, variance = counted - expected", Number(row.counted_cash) === 600 && Math.abs(Number(row.variance) - (600 - wantExpected)) < 0.005, JSON.stringify(row));
    r = await acts.saveCashBookDay({ day: yesterday, openingFloat: 1000, includeUdhaar: false, denominations: { 500: 2, 100: 1, 20: 1 }, notes: "again" });
    ({ rows: [row] } = await pg.query("select * from cash_book_days where store_id=$1 and day=$2", [A.storeId, yesterday]));
    ok("re-save updates the same row (unique per day)", r.success && Number(row.counted_cash) === 1120 && row.notes === "again", JSON.stringify(row));
    const n1 = (await pg.query("select count(*)::int c from cash_book_days where store_id=$1 and day=$2", [A.storeId, yesterday])).rows[0].c;
    ok("only one row for that day", n1 === 1);

    ok("future day rejected", (await acts.saveCashBookDay({ day: cash.shiftDay(today, 3), openingFloat: 0, includeUdhaar: false, denominations: {} })).error === "futureDay");
    ok("bad day rejected", (await acts.saveCashBookDay({ day: "2026-13-45", openingFloat: 0, includeUdhaar: false, denominations: {} })).error === "invalidInput");
    ok("negative float rejected", (await acts.saveCashBookDay({ day: today, openingFloat: -5, includeUdhaar: false, denominations: {} })).error === "invalidInput");
    ok("lock a day that was never saved fails", (await acts.lockCashBookDay(today)).error === "notSaved");

    // role checks at the action
    asA("staff");
    ok("staff cannot save", (await acts.saveCashBookDay({ day: yesterday, openingFloat: 0, includeUdhaar: false, denominations: {} })).error === "forbidden");
    asA("pharmacist");
    ok("pharmacist cannot save", (await acts.saveCashBookDay({ day: yesterday, openingFloat: 0, includeUdhaar: false, denominations: {} })).error === "forbidden");
    asA("accountant");

    r = await acts.lockCashBookDay(yesterday);
    ok("accountant can lock", r.success === true, JSON.stringify(r));
    ok("locked day cannot be re-saved", (await acts.saveCashBookDay({ day: yesterday, openingFloat: 5, includeUdhaar: false, denominations: {} })).error === "dayLocked");
    ok("accountant cannot unlock (action)", (await acts.unlockCashBookDay(yesterday)).error === "ownerOnly");

    // DB trigger: direct edits to a locked day are refused, even as the owner through the API
    asA();
    const direct = await cA.from("cash_book_days").update({ counted_cash: 1, variance: 1 - Number(row.expected_cash) }).eq("store_id", A.storeId).eq("day", yesterday).select("id");
    ok("trigger refuses changing a locked day", !!direct.error, JSON.stringify(direct));
    const delLocked = await cA.from("cash_book_days").delete().eq("store_id", A.storeId).eq("day", yesterday).select("id");
    ok("locked day cannot be deleted", !delLocked.error && delLocked.data.length === 0);

    // DB trigger: a non-owner cannot unlock directly (set role to accountant in the DB, fresh session)
    await setRole("accountant");
    const cAcc = await signIn(A);
    const unl = await cAcc.from("cash_book_days").update({ locked_at: null, locked_by: null }).eq("store_id", A.storeId).eq("day", yesterday).select("id");
    ok("trigger: accountant cannot unlock directly", !!unl.error, JSON.stringify(unl));
    const accWrite = await cAcc.from("post_dated_cheques").insert({ store_id: A.storeId, direction: "received", party_name: "acc role", cheque_no: "1", amount: 5, cheque_date: today }).select("id").single();
    ok("accountant can write cheques (RLS)", !accWrite.error, accWrite.error?.message);
    await setRole("staff");
    const cStaff = await signIn(A);
    const stRead = await cStaff.from("cash_book_days").select("id").eq("store_id", A.storeId);
    ok("staff can read the cash book (RLS)", !stRead.error && stRead.data.length >= 1);
    const stIns = await cStaff.from("post_dated_cheques").insert({ store_id: A.storeId, direction: "received", party_name: "staff", cheque_no: "1", amount: 5, cheque_date: today });
    ok("staff cannot write cheques (RLS)", !!stIns.error);
    await setRole("owner");
    const cA2 = await signIn(A);
    state.client = cA2;

    r = await acts.unlockCashBookDay(yesterday);
    ok("owner unlocks", r.success === true, JSON.stringify(r));
    ok("unlock audited", state.audits.some((a) => a.action === "accounts.cash_day_unlock"));
    ok("lock audited", state.audits.some((a) => a.action === "accounts.cash_day_lock"));
    ok("save audited", state.audits.some((a) => a.action === "accounts.cash_day_save"));
    ok("unlocking an open day fails", (await acts.unlockCashBookDay(yesterday)).error === "notSaved");

    // DB checks
    const bad = await cA2.from("cash_book_days").insert({ store_id: A.storeId, day: cash.shiftDay(today, -9), counted_cash: 10, expected_cash: 5, variance: 99 });
    ok("DB: inconsistent variance refused", !!bad.error);
    const badDen = await cA2.from("cash_book_days").insert({ store_id: A.storeId, day: cash.shiftDay(today, -9), denominations: [1, 2] });
    ok("DB: denominations must be an object", !!badDen.error);

    // opening float suggestion round-trip: today's suggestion = yesterday's counted
    const { data: hist } = await cA2.from("cash_book_days").select("day, counted_cash").eq("store_id", A.storeId);
    ok("opening float suggested from previous counted day", cash.suggestedOpeningFloat(hist, today) === 1120, JSON.stringify(hist));

    // ---------------------------------------------------------------- cash book cross-store
    asB();
    const bSee = await cB.from("cash_book_days").select("id").eq("store_id", A.storeId);
    ok("store B cannot read A's cash book", !bSee.error && bSee.data.length === 0);
    const bIns = await cB.from("cash_book_days").insert({ store_id: A.storeId, day: cash.shiftDay(today, -20), counted_cash: 0 });
    ok("store B cannot insert into A's cash book", !!bIns.error);
    const bUpd = await cB.from("cash_book_days").update({ notes: "hacked" }).eq("store_id", A.storeId).eq("day", yesterday).select("id");
    ok("store B cannot update A's day", !bUpd.error && bUpd.data.length === 0);
    ok("store B's lock action cannot touch A's day", (await acts.lockCashBookDay(yesterday)).error === "notSaved");

    // ---------------------------------------------------------------- cheques
    asA();
    const chq = { direction: "received", partyType: "customer", partyName: "Ram Lal", chequeNo: "000123", bank: "SBI", amount: 2500.5, chequeDate: cash.shiftDay(today, 3), notes: "pdc" };
    r = await acts.saveCheque(chq);
    ok("owner adds a cheque", r.success && r.id > 0, JSON.stringify(r));
    const cid = r.id;
    r = await acts.saveCheque({ ...chq, id: cid, amount: 3000 });
    ok("owner edits a cheque", r.success === true);
    ({ rows: [row] } = await pg.query("select * from post_dated_cheques where id=$1", [cid]));
    ok("edit stored", Number(row.amount) === 3000 && row.status === "pending" && Number(row.store_id) === A.storeId, JSON.stringify(row));
    ok("amount 0 refused (action)", (await acts.saveCheque({ ...chq, amount: 0 })).error === "invalidInput");
    ok("bad direction refused (action)", (await acts.saveCheque({ ...chq, direction: "sideways" })).error === "invalidInput");
    ok("blank party refused (action)", (await acts.saveCheque({ ...chq, partyName: "  " })).error === "invalidInput");
    const dbBad = await cA2.from("post_dated_cheques").insert({ store_id: A.storeId, direction: "received", party_name: "x", cheque_no: "1", amount: 0, cheque_date: today });
    ok("DB: amount > 0 enforced", !!dbBad.error);
    const dbBad2 = await cA2.from("post_dated_cheques").insert({ store_id: A.storeId, direction: "received", party_name: "x", cheque_no: "1", amount: 5, cheque_date: today, status: "lost" });
    ok("DB: status check enforced", !!dbBad2.error);
    const dbBad3 = await cA2.from("post_dated_cheques").insert({ store_id: A.storeId, direction: "received", party_type: "alien", party_name: "x", cheque_no: "1", amount: 5, cheque_date: today });
    ok("DB: party type check enforced", !!dbBad3.error);

    ok("pending -> cleared allowed", (await acts.setChequeStatus(cid, "deposited")).success === true);
    ok("deposited -> cleared allowed", (await acts.setChequeStatus(cid, "cleared")).success === true);
    ok("cleared -> pending refused", (await acts.setChequeStatus(cid, "pending")).error === "badTransition");
    ok("unknown status refused", (await acts.setChequeStatus(cid, "weird")).error === "invalidInput");
    ok("status change audited", state.audits.filter((a) => a.action === "accounts.cheque_status").length === 2);

    // cross-store on cheques
    asB();
    ok("B cannot see A's cheque via DB", (await cB.from("post_dated_cheques").select("id").eq("id", cid)).data.length === 0);
    ok("B cannot change A's cheque via action", (await acts.setChequeStatus(cid, "bounced")).error === "notFound");
    ok("B cannot edit A's cheque via action", (await acts.saveCheque({ ...chq, id: cid })).error === "notFound");
    ok("B cannot delete A's cheque via action", (await acts.deleteCheque(cid)).error === "notFound");
    const bDel = await cB.from("post_dated_cheques").delete().eq("id", cid).select("id");
    ok("B cannot delete A's cheque via API", !bDel.error && bDel.data.length === 0);
    const bInsC = await cB.from("post_dated_cheques").insert({ store_id: A.storeId, direction: "issued", party_name: "x", cheque_no: "9", amount: 5, cheque_date: today });
    ok("B cannot insert a cheque into A", !!bInsC.error);

    asA();
    ok("owner deletes a cheque", (await acts.deleteCheque(cid)).success === true);
    ok("deleted cheque gone", (await pg.query("select 1 from post_dated_cheques where id=$1", [cid])).rowCount === 0);
    ok("delete audited", state.audits.some((a) => a.action === "accounts.cheque_delete"));

    // ---------------------------------------------------------------- supplier credit days
    const sup = (await pg.query("insert into suppliers (store_id, name, gst_no) values ($1,'Acc Test Supplier','27AAAAA0000A1Z5') returning id", [A.storeId])).rows[0].id;
    ok("credit days set", (await acts.setSupplierCreditDays(sup, 30)).success === true);
    ok("credit days stored", (await pg.query("select credit_days from suppliers where id=$1", [sup])).rows[0].credit_days === 30);
    ok("credit days cleared (null)", (await acts.setSupplierCreditDays(sup, null)).success === true);
    ok("credit days 366 refused (action)", (await acts.setSupplierCreditDays(sup, 366)).error === "invalidInput");
    ok("credit days 1.5 refused (action)", (await acts.setSupplierCreditDays(sup, 1.5)).error === "invalidInput");
    const dbDays = await cA2.from("suppliers").update({ credit_days: 400 }).eq("id", sup).select("id");
    ok("DB: credit_days 0..365 enforced", !!dbDays.error);
    asB();
    ok("B cannot set A's supplier credit days", (await acts.setSupplierCreditDays(sup, 10)).error === "notFound");
    asA("staff");
    ok("staff cannot set credit days", (await acts.setSupplierCreditDays(sup, 10)).error === "forbidden");
    asA();

    // ---------------------------------------------------------------- GST + payables query shapes as signed-in owner
    const gst = load("lib/gst-summary.ts");
    const salesQ = await cA2.from("sales")
      .select("id, sale_number, sale_date, subtotal, cgst_amount, sgst_amount, igst_amount, round_off, total, payment_mode, cash_portion, customers(name, gst_number), sale_items(quantity, unit_price, discount_percent, gst_percent)")
      .eq("store_id", A.storeId).eq("status", "completed").order("id").limit(1000);
    ok("sales register query (nested customers + sale_items) works", !salesQ.error, salesQ.error?.message);
    const purQ = await cA2.from("purchases")
      .select("id, invoice_number, purchase_date, subtotal, cgst_amount, sgst_amount, total, is_gst_inclusive, suppliers(name, gst_no), purchase_items(quantity, unit_cost, discount_percent, scheme_percent, gst_percent)")
      .eq("store_id", A.storeId).order("id").limit(1000);
    ok("purchase register query (nested suppliers + purchase_items) works", !purQ.error, purQ.error?.message);
    const sales = salesQ.data ?? [];
    const lines = sales.flatMap((s) => (s.sale_items ?? []).map((l) => ({ ...l, sale_id: s.id })));
    const purchases = purQ.data ?? [];
    const plines = purchases.flatMap((p) => (p.purchase_items ?? []).map((l) => ({ ...l, purchase_id: p.id })));
    const sum = gst.buildSummary(gst.salesByRate(sales, lines), gst.purchasesByRate(purchases, plines));
    const st = gst.salesTotals(sales);
    const pt = gst.purchaseTotals(purchases);
    console.log(`      (real data: ${sales.length} sales, ${purchases.length} purchases, rates ${sum.rows.map((x) => x.rate).join(",")})`);
    ok("rate table taxable = register taxable (sales)", Math.abs(sum.totals.salesTaxable - st.taxable) < 0.05 * Math.max(1, sales.length), `${sum.totals.salesTaxable} vs ${st.taxable}`);
    ok("rate table tax = register tax (sales)", Math.abs(sum.outputTax - (st.cgst + st.sgst + st.igst)) < 0.05 * Math.max(1, sales.length), `${sum.outputTax} vs ${st.cgst + st.sgst + st.igst}`);
    ok("rate table = register (purchases)", Math.abs(sum.totals.purchaseTaxable - pt.taxable) < 0.05 * Math.max(1, purchases.length) && Math.abs(sum.inputTax - (pt.cgst + pt.sgst)) < 0.05 * Math.max(1, purchases.length));
    ok("register rows match header width", gst.salesRegisterRows(sales).every((x) => x.length === gst.SALES_CSV_HEADER.length) && gst.purchaseRegisterRows(purchases).every((x) => x.length === gst.PURCHASE_CSV_HEADER.length));
    const ledQ = await cA2.from("supplier_payable_transactions").select("id, supplier_id, amount, created_at").eq("store_id", A.storeId).in("supplier_id", [sup]).order("id").range(0, 999);
    ok("payables ledger query works", !ledQ.error, ledQ.error?.message);
    const purDates = await cA2.from("purchases").select("supplier_id, purchase_date").eq("store_id", A.storeId).in("supplier_id", [sup]).order("id").range(0, 999);
    ok("payables last-purchase query works", !purDates.error, purDates.error?.message);
    const retQ = await cA2.from("sale_returns").select("total_refund, sales!inner(customer_id, status)").eq("store_id", A.storeId).gte("return_date", "2020-01-01").order("id").range(0, 9);
    ok("cash-book returns query (sales!inner) works", !retQ.error, retQ.error?.message);
    const udQ = await cA2.from("customer_credit_transactions").select("amount").eq("store_id", A.storeId).eq("type", "payment").order("id").range(0, 9);
    ok("cash-book udhaar query works", !udQ.error, udQ.error?.message);

    // landing page queries
    const lp = await cA2.from("post_dated_cheques").select("id", { count: "exact", head: true }).eq("store_id", A.storeId).eq("status", "pending").lte("cheque_date", cash.shiftDay(today, 7));
    ok("landing cheques count query works", !lp.error, lp.error?.message);
  } finally {
    await setRole("owner").catch(() => {});
    await cleanup().catch((e) => console.error("cleanup failed", e.message));
    await pg.end().catch(() => {});
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error("TEST CRASHED:", e);
  process.exit(2);
});
