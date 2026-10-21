/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// End-to-end test of the REAL server action code for opening balances and bulk imports (customers + suppliers):
// lib/actions/customers.ts, suppliers.ts, customer-import.ts, supplier-import.ts, lib/opening-balance.ts and
// lib/supabase/fetch-all.ts. They run against the real database through PostgREST as a real signed-in throwaway
// owner, so row-level security applies exactly as in production. Only Next-specific modules are replaced by shims.
// Everything the test creates (store, user, customers, ledger rows, audit rows) is deleted at the end.
//
// Needs .env (SUPABASE_DB_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY)
// and the migrations 20261021120000 + 20261021180000 applied.
//
// Run from the project root:   npm run test:opening-actions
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

// ---------------------------------------------------------------- module loader with shims for Next-only modules
const state = { client: null, profile: null, audits: [] };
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
    if (id === "@/lib/supabase/server") return { createClient: async () => state.client };
    if (id === "@/lib/auth/get-profile")
      return {
        getCurrentProfile: async () => state.profile,
        canSetOpeningBalance: (r) => ["owner", "pharmacist", "accountant"].includes(r),
        canEditInventory: (r) => ["owner", "pharmacist"].includes(r),
      };
    if (id === "@/lib/audit") return { logAuditEvent: async (a) => state.audits.push(a) };
    if (id.startsWith("@/")) return load(id.slice(2) + ".ts");
    return require(id);
  };
  new Function("module", "exports", "require", js)(mod, mod.exports, localRequire);
  return mod.exports;
}

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};

(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const admin = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const stamp = Date.now();
  const email = `e2e-owner-${stamp}@example.invalid`;
  const password = `Tmp-${stamp}-Aa1!`;
  let userId = null, storeId = null, otherStoreId = null;
  try {
    storeId = Number((await pg.query("insert into stores(name) values ($1) returning id", ["E2E TEST STORE " + stamp])).rows[0].id);
    otherStoreId = Number((await pg.query("insert into stores(name) values ($1) returning id", ["E2E OTHER STORE " + stamp])).rows[0].id);
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw new Error("createUser: " + created.error.message);
    userId = created.data.user.id;
    await pg.query("insert into profiles(id, store_id, role, full_name, is_active) values ($1,$2,'owner','E2E Owner',true) on conflict (id) do update set store_id=excluded.store_id, role='owner', is_active=true", [userId, storeId]);
    const anon = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    const signed = await anon.auth.signInWithPassword({ email, password });
    if (signed.error) throw new Error("signIn: " + signed.error.message);
    state.client = mkClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${signed.data.session.access_token}` } },
    });
    const setRole = (role) => (state.profile = { id: userId, store_id: storeId, role, full_name: "E2E", is_active: true });
    setRole("owner");
    const otherCust = (await pg.query("insert into customers(store_id,name) values ($1,'Other Store Person') returning id", [otherStoreId])).rows[0].id;
    const otherSup = (await pg.query("insert into suppliers(store_id,name) values ($1,'Other Store Supplier') returning id", [otherStoreId])).rows[0].id;

    const imp = load("lib/actions/customer-import.ts");
    const sup = load("lib/actions/supplier-import.ts");
    const cust = load("lib/actions/customers.ts");
    const supl = load("lib/actions/suppliers.ts");
    const q = async (sql, p) => (await pg.query(sql, p)).rows;
    const bal = async (name) => Number((await q("select credit_balance from customers where store_id=$1 and name=$2", [storeId, name]))[0]?.credit_balance ?? NaN);
    const row = (n, name, phone, balance, extra = {}) => ({ rowNumber: n, name, phone, address: null, area: null, creditLimit: null, openingBalance: balance, ...extra });
    const run = (rows, o = {}) => imp.importCustomerChunk({ rows, applyToExisting: true, dryRun: false, batchId: randomUUID(), sourceName: "test.xlsx", ...o });

    // ============ CUSTOMER IMPORT: check run writes nothing
    const rows = [
      row(2, "Ramesh Kumar", "9876543210", 1500, { address: "12 MG Road", area: "Andheri", creditLimit: 5000 }),
      row(3, "Sunita Devi", "9123456780", 2250.5),
      row(4, "Mohan Lal", "9988776655", -300, { area: "Dadar" }),
      row(5, "Geeta Sharma", null, null, { address: "Near Station" }),
      row(6, "Sunita Devi", "9876543210", 40), // same phone as Ramesh, a different person
    ];
    let r = await imp.importCustomerChunk({ rows, applyToExisting: true, dryRun: true });
    check("check run needs no batch id and reports 5 would be created", !r.error && r.results.length === 5 && r.results.every((x) => x.outcome === "created"), JSON.stringify(r));
    check("check run wrote nothing", (await q("select count(*)::int n from customers where store_id=$1", [storeId]))[0].n === 0);
    r = await imp.importCustomerChunk({ rows, applyToExisting: true, dryRun: false });
    check("a real run without a batch id is refused", r.error === "invalidInput", JSON.stringify(r));

    // ============ real run
    const B1 = randomUUID();
    r = await imp.importCustomerChunk({ rows, applyToExisting: true, dryRun: false, batchId: B1, sourceName: "register.xlsx" });
    check("import: 5 created, 4 balances set, 1 none", !r.error && r.results.filter((x) => x.outcome === "created").length === 5 && r.results.filter((x) => x.balance === "set").length === 4, JSON.stringify(r));
    check("balances 1500 / 2250.50 / -300", (await bal("Ramesh Kumar")) === 1500 && Number((await q("select credit_balance from customers where store_id=$1 and phone='9123456780'", [storeId]))[0].credit_balance) === 2250.5 && (await bal("Mohan Lal")) === -300);
    check("shared phone, different name => two customers", Number((await q("select count(*)::int n from customers where store_id=$1 and phone='9876543210'", [storeId]))[0].n) === 2);
    check("customers carry the batch id", Number((await q("select count(*)::int n from customers where import_batch_id=$1", [B1]))[0].n) === 5);
    check("ledger rows carry the batch id and is_opening", Number((await q("select count(*)::int n from customer_credit_transactions where import_batch_id=$1 and is_opening", [B1]))[0].n) === 4);
    check("batch row recorded with file name", (await q("select source_name, kind from import_batches where id=$1", [B1]))[0].source_name === "register.xlsx");
    check("audit: customer.import event with the batch id", state.audits.some((a) => a.action === "customer.import" && a.targetId === B1));
    check("audit_logs rows for balances", (await q("select count(*)::int n from audit_logs where store_id=$1 and action='customer.opening_balance'", [storeId]))[0].n === 4);

    // ============ safe to run again; fill-missing; corrections
    r = await run(rows, { batchId: B1 });
    check("rerun: nothing created, balances unchanged", r.results.every((x) => x.outcome === "existing") && r.results.filter((x) => x.balance === "unchanged").length === 4, JSON.stringify(r.results));
    check("rerun: no duplicate customers / ledger rows", Number((await q("select count(*)::int n from customers where store_id=$1", [storeId]))[0].n) === 5 && Number((await q("select count(*)::int n from customer_credit_transactions where store_id=$1", [storeId]))[0].n) === 4);
    const dry = await imp.importCustomerChunk({ rows, applyToExisting: true, dryRun: true });
    check("check run of the same file says 0 balances would change", dry.results.every((x) => x.outcome === "existing" && (x.balance === "unchanged" || x.balance === "none")), JSON.stringify(dry.results));
    const fill = [row(5, "Geeta Sharma", null, null, { address: "SHOULD NOT OVERWRITE", area: "Borivali", creditLimit: 800 })];
    r = await run(fill, { fillMissing: true });
    const geeta = (await q("select address, area, credit_limit from customers where store_id=$1 and name='Geeta Sharma'", [storeId]))[0];
    check("fill missing: blank area + credit limit filled, existing address untouched", geeta.address === "Near Station" && geeta.area === "Borivali" && Number(geeta.credit_limit) === 800 && r.results[0].filled === true, JSON.stringify([geeta, r.results]));
    r = await run(fill, { fillMissing: true });
    check("fill missing is idempotent", r.results[0].filled !== true);
    r = await run(fill.map((x) => ({ ...x, area: "Changed", creditLimit: 1 })), { fillMissing: false });
    check("fill missing OFF changes nothing", (await q("select area from customers where store_id=$1 and name='Geeta Sharma'", [storeId]))[0].area === "Borivali");
    const changed = rows.map((x) => (x.rowNumber === 2 ? { ...x, openingBalance: 1000 } : x));
    await run(changed, { applyToExisting: false });
    check("update-existing OFF leaves balances alone", (await bal("Ramesh Kumar")) === 1500);
    await run(changed, { applyToExisting: true });
    check("update-existing ON corrects to 1000 with a new ledger row", (await bal("Ramesh Kumar")) === 1000 && Number((await q("select count(*)::int n from customer_credit_transactions where store_id=$1 and is_opening", [storeId]))[0].n) === 5);

    // ============ bad input
    r = await run([row(2, "X", "123", null), row(3, "Dup One", null, null), row(4, " dup  one ", null, 5)]);
    check("bad phone rejected, in-chunk duplicate rejected", r.results.find((x) => x.rowNumber === 2)?.outcome === "invalid" && r.results.find((x) => x.rowNumber === 4)?.code === "duplicateInFile", JSON.stringify(r.results));
    r = await run([row(2, "Huge", null, 1e12)]);
    check("absurd balance rejected", r.results[0].outcome === "invalid", JSON.stringify(r));
    r = await imp.importCustomerChunk({ rows: [], applyToExisting: true, dryRun: false, batchId: randomUUID() });
    check("empty rows rejected", r.error === "invalidInput");
    r = await run([row(2, "Foreign Batch", null, 5)], { batchId: (await q("insert into import_batches(id,store_id,kind,created_by) values ($1,$2,'customers',$3) returning id", [randomUUID(), otherStoreId, userId]))[0].id });
    check("a batch id from another store is refused", r.error === "batchFailed", JSON.stringify(r));

    // ============ permissions
    setRole("staff");
    r = await run(rows);
    check("staff cannot import", r.error === "notAllowed");
    r = await imp.loadCustomerIndex();
    check("staff cannot load the customer index", r.error === "notAllowed");
    setRole("accountant");
    r = await run([row(2, "By Accountant", null, 10)]);
    check("accountant can import customers", !r.error && r.results[0].outcome === "created" && r.results[0].balance === "set", JSON.stringify(r));
    r = await sup.importSupplierChunk({ rows: [{ rowNumber: 2, name: "Acc Supplier", phone: null, address: null, gstNo: null, openingBalance: 5 }], applyToExisting: true, dryRun: false, batchId: randomUUID() });
    check("accountant cannot import suppliers (cannot create them)", r.error === "notAllowed", JSON.stringify(r));
    setRole("owner");

    // ============ customer index + pagination past PostgREST's 1000-row cap
    const idx = await imp.loadCustomerIndex();
    check("customer index lists name + phone", !idx.error && idx.customers.some(([n, p]) => n === "Ramesh Kumar" && p === "9876543210"), JSON.stringify(idx).slice(0, 200));
    const big = Array.from({ length: 200 }, (_, i) => row(i + 2, `Bulk Customer ${i}`, i % 2 ? `9${String(100000000 + i).padStart(9, "0")}` : null, i % 3 === 0 ? 100 + i : null));
    const t0 = Date.now();
    r = await run(big);
    console.log(`      (200-row chunk took ${Date.now() - t0} ms)`);
    check("200-row chunk imports fully", !r.error && r.results.filter((x) => x.outcome === "created").length === 200);
    await pg.query("insert into customers(store_id,name,phone) select $1, 'Pad '||g, null from generate_series(1,1000) g", [storeId]);
    const { fetchAllRows } = load("lib/supabase/fetch-all.ts");
    const all = await fetchAllRows((from, to) => state.client.from("customers").select("id,name").eq("store_id", storeId).order("name").order("id").range(from, to));
    const dbCount = Number((await q("select count(*)::int n from customers where store_id=$1", [storeId]))[0].n);
    const plain = await state.client.from("customers").select("id").eq("store_id", storeId);
    check(`PostgREST alone truncates at 1000 (got ${plain.data.length}); fetchAllRows returns all ${dbCount}`, plain.data.length === 1000 && all.data.length === dbCount && !all.error);

    // ============ UNDO a customer import
    const B2 = randomUUID();
    const undoRows = [row(2, "Undo New A", "9700000001", 100), row(3, "Undo New B", null, -40), row(4, "Undo Used", "9700000003", 300), row(5, "Ramesh Kumar", "9876543210", 777)];
    await imp.importCustomerChunk({ rows: undoRows, applyToExisting: true, dryRun: false, batchId: B2, sourceName: "undo-me.xlsx" });
    check("setup: Ramesh's opening changed to 777 by this batch", (await bal("Ramesh Kumar")) === 777);
    const usedId = Number((await q("select id from customers where store_id=$1 and name='Undo Used'", [storeId]))[0].id);
    await state.client.from("customer_credit_transactions").insert({ store_id: storeId, customer_id: usedId, type: "payment", amount: -50, created_by: userId });
    const u = await imp.undoCustomerImport(B2);
    check("undo: removed 2 unused, kept 1 with a payment, reversed 1 existing balance", !u.error && u.deleted === 2 && u.kept === 1 && u.reversed === 1, JSON.stringify(u));
    check("undo: Ramesh back to 1000", (await bal("Ramesh Kumar")) === 1000, String(await bal("Ramesh Kumar")));
    check("undo: used customer stays", (await q("select count(*)::int n from customers where id=$1", [usedId]))[0].n === 1);
    check("undo: audit logged", (await q("select count(*)::int n from audit_logs where store_id=$1 and action='customer.import_undone'", [storeId]))[0].n === 1);
    const u2 = await imp.undoCustomerImport(B2);
    check("undo twice refused", u2.error === "alreadyUndone", JSON.stringify(u2));
    const u3 = await imp.undoCustomerImport(randomUUID());
    check("undo of an unknown batch refused", u3.error === "importNotFound", JSON.stringify(u3));
    setRole("staff");
    check("staff cannot undo", (await imp.undoCustomerImport(B1)).error === "notAllowed");
    setRole("owner");
    const sums = await state.client.rpc("import_batch_summaries", { p_kind: "customers" });
    check("recent imports list shows the batch with its counts", !sums.error && sums.data.some((s) => s.id === B2 && s.undone_at && Number(s.created_count) === 1), JSON.stringify(sums.data?.slice(0, 2)));

    // ============ createCustomer: optional second step
    const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
    let s = await cust.createCustomer({}, form({ name: "Two Step Owes", phone: "9000000001", openingAmount: "750.25", openingType: "owes", openingAsOf: "2026-04-01", openingNote: "old register" }));
    check("createCustomer with balance", !!s.success && !s.balanceError && (await bal("Two Step Owes")) === 750.25, JSON.stringify(s));
    s = await cust.createCustomer({}, form({ name: "Two Step Advance", phone: "9000000002", openingAmount: "100", openingType: "advance" }));
    check("createCustomer advance => -100", !!s.success && (await bal("Two Step Advance")) === -100);
    s = await cust.createCustomer({}, form({ name: "Two Step Skipped", phone: "9000000003", openingAmount: "", openingType: "owes" }));
    check("skipping step 2 => zero balance", !!s.success && (await bal("Two Step Skipped")) === 0);
    s = await cust.createCustomer({}, form({ name: "Two Step Bad", phone: "9000000004", openingAmount: "-5", openingType: "owes" }));
    check("negative amount rejected, no customer created", s.error === "invalidOpeningBalance" && Number((await q("select count(*)::int n from customers where store_id=$1 and name='Two Step Bad'", [storeId]))[0].n) === 0);
    setRole("staff");
    s = await cust.createCustomer({}, form({ name: "Staff Tries", phone: "9000000006", openingAmount: "500", openingType: "owes" }));
    check("staff with a balance refused, no customer created", s.error === "balanceNotAllowed" && Number((await q("select count(*)::int n from customers where store_id=$1 and name='Staff Tries'", [storeId]))[0].n) === 0);
    s = await cust.createCustomer({}, form({ name: "Staff Plain", phone: "9000000007" }));
    check("staff without a balance works as before", !!s.success && !s.error);
    setRole("owner");

    // ============ setCustomerOpeningBalance
    const cid = Number((await q("select id from customers where store_id=$1 and name='Two Step Skipped'", [storeId]))[0].id);
    let o = await cust.setCustomerOpeningBalance(cid, { amount: 640, type: "owes" });
    check("set opening balance on an existing customer", !o.error && o.balance === 640, JSON.stringify(o));
    o = await cust.setCustomerOpeningBalance(cid, { amount: 640, type: "owes" });
    check("same amount again => unchanged", o.unchanged === true);
    o = await cust.setCustomerOpeningBalance(cid, { amount: 200, type: "advance" });
    check("correct to a 200 advance", o.balance === -200);
    o = await cust.setCustomerOpeningBalance(cid, { amount: 0, type: "owes" });
    check("setting 0 clears it", o.balance === 0);
    o = await cust.setCustomerOpeningBalance(Number(otherCust), { amount: 50, type: "owes" });
    check("another store's customer refused", o.error === "balanceSaveFailed");
    check("negative input rejected", (await cust.setCustomerOpeningBalance(cid, { amount: -5, type: "owes" })).error === "invalidOpeningBalance");

    // ============ tampering through the API is still blocked
    const richId = Number((await q("select id from customers where store_id=$1 and name='Two Step Owes'", [storeId]))[0].id);
    const t1 = await state.client.from("customer_credit_transactions").insert({ store_id: storeId, customer_id: cid, type: "payment", amount: -1, created_by: userId, is_opening: true });
    check("API cannot write an is_opening customer row", !!t1.error);
    const t2 = await state.client.from("customer_credit_transactions").insert({ store_id: storeId, customer_id: cid, type: "adjustment", amount: 999, created_by: userId });
    check("API cannot write an adjustment directly", !!t2.error);
    const t3 = await state.client.from("customers").update({ credit_balance: 0 }).eq("id", richId);
    check("API cannot edit credit_balance directly", !!t3.error && Number((await q("select credit_balance from customers where id=$1", [richId]))[0].credit_balance) === 750.25);
    const t4 = await state.client.from("import_batches").update({ undone_at: new Date().toISOString() }).eq("id", B1);
    check("API cannot mark a batch undone", Number((await q("select count(*)::int n from import_batches where id=$1 and undone_at is null", [B1]))[0].n) === 1, JSON.stringify(t4.error));

    // ============ SUPPLIERS
    const srow = (n, name, phone, balance, extra = {}) => ({ rowNumber: n, name, phone, address: null, gstNo: null, openingBalance: balance, ...extra });
    const SB = randomUUID();
    const srows = [srow(2, "Sharma Distributors", "9876500001", 45000, { gstNo: "27AABCU9603R1ZM", address: "Pharma Lane" }), srow(3, "Mahesh Agencies", null, 12500.5), srow(4, "Care Pharma", null, -2000), srow(5, "New Stockist", null, null)];
    r = await sup.importSupplierChunk({ rows: srows, applyToExisting: true, dryRun: true });
    check("supplier check run writes nothing", !r.error && r.results.length === 4 && Number((await q("select count(*)::int n from suppliers where store_id=$1", [storeId]))[0].n) === 0);
    r = await sup.importSupplierChunk({ rows: srows, applyToExisting: true, dryRun: false, batchId: SB, sourceName: "stockists.xlsx" });
    const sb = async (name) => Number((await q("select payable_balance from suppliers where store_id=$1 and name=$2", [storeId, name]))[0].payable_balance);
    check("supplier import: 4 created, 3 balances", !r.error && r.results.filter((x) => x.outcome === "created").length === 4 && r.results.filter((x) => x.balance === "set").length === 3, JSON.stringify(r));
    check("supplier payable 45000 / 12500.50 / -2000", (await sb("Sharma Distributors")) === 45000 && (await sb("Mahesh Agencies")) === 12500.5 && (await sb("Care Pharma")) === -2000);
    check("supplier GSTIN + address saved", (await q("select gst_no, address from suppliers where store_id=$1 and name='Sharma Distributors'", [storeId]))[0].gst_no === "27AABCU9603R1ZM");
    r = await sup.importSupplierChunk({ rows: srows, applyToExisting: true, dryRun: false, batchId: SB });
    check("supplier rerun: nothing created, balances unchanged", r.results.every((x) => x.outcome === "existing") && r.results.filter((x) => x.balance === "unchanged").length === 3);
    r = await sup.importSupplierChunk({ rows: [srow(2, "New Stockist", null, null, { gstNo: "27AABCU9603R1ZM", address: "Filled" })], applyToExisting: true, fillMissing: true, dryRun: false, batchId: SB });
    check("supplier fill missing: GSTIN + address filled", r.results[0].filled === true && (await q("select gst_no, address from suppliers where store_id=$1 and name='New Stockist'", [storeId]))[0].address === "Filled");
    r = await sup.importSupplierChunk({ rows: [srow(2, "Bad Gst", null, null, { gstNo: "123" })], applyToExisting: true, dryRun: true });
    check("supplier: invalid GSTIN rejected by the server", r.results[0].outcome === "invalid");
    let st = await supl.setSupplierOpeningBalance(Number(otherSup), { amount: 5, type: "owes" });
    check("supplier: another store's supplier refused", st.error === "balanceSaveFailed");
    const sid = Number((await q("select id from suppliers where store_id=$1 and name='New Stockist'", [storeId]))[0].id);
    st = await supl.setSupplierOpeningBalance(sid, { amount: 900, type: "owes" });
    check("setSupplierOpeningBalance sets 900", !st.error && st.balance === 900, JSON.stringify(st));
    st = await supl.setSupplierOpeningBalance(sid, { amount: 900, type: "owes" });
    check("setSupplierOpeningBalance same => unchanged", st.unchanged === true);
    let ss = await supl.createSupplier({}, form({ name: "Two Step Supplier", phone: "9000000010", openingAmount: "333", openingType: "owes" }));
    check("createSupplier with a payable", !!ss.success && !ss.balanceError && (await sb("Two Step Supplier")) === 333, JSON.stringify(ss));
    ss = await supl.createSupplier({}, form({ name: "Bad Sup", openingAmount: "-1" }));
    check("createSupplier negative amount rejected, nothing created", ss.error === "invalidOpeningBalance" && Number((await q("select count(*)::int n from suppliers where store_id=$1 and name='Bad Sup'", [storeId]))[0].n) === 0);
    const s1 = await state.client.from("supplier_payable_transactions").insert({ store_id: storeId, supplier_id: sid, type: "payment", amount: -1, created_by: userId, is_opening: true });
    check("API cannot write an is_opening supplier row", !!s1.error);
    // undo: one supplier gets a purchase (kept), the rest go
    const purchase = (await q("select id from purchases limit 1"))[0];
    const usedSupplier = Number((await q("select id from suppliers where store_id=$1 and name='Sharma Distributors'", [storeId]))[0].id);
    if (purchase) {
      // a real purchase for this store is needed to prove the "kept" path; create a minimal one only if possible
    }
    await pg.query("insert into supplier_payable_transactions(store_id,supplier_id,type,amount,created_by) values ($1,$2,'payment',-100,$3)", [storeId, usedSupplier, userId]);
    const us = await sup.undoSupplierImport(SB);
    check("supplier undo: 3 removed, 1 kept (has a payment)", !us.error && us.deleted === 3 && us.kept === 1, JSON.stringify(us));
    check("supplier undo: used supplier stays", (await q("select count(*)::int n from suppliers where id=$1", [usedSupplier]))[0].n === 1);
    check("supplier undo twice refused", (await sup.undoSupplierImport(SB)).error === "alreadyUndone");
    check("a customer batch cannot be undone as suppliers", (await sup.undoSupplierImport(B1)).error === "importNotFound");
  } catch (e) {
    fail++;
    console.log("FAIL  harness error:", e.stack || e.message);
  } finally {
    try {
      const stores = [storeId, otherStoreId].filter(Boolean);
      if (stores.length) {
        await pg.query("delete from audit_logs where store_id = any($1)", [stores]);
        await pg.query("delete from customer_credit_transactions where store_id = any($1)", [stores]);
        await pg.query("delete from supplier_payable_transactions where store_id = any($1)", [stores]);
        await pg.query("delete from customers where store_id = any($1)", [stores]);
        await pg.query("delete from suppliers where store_id = any($1)", [stores]);
        await pg.query("delete from import_batches where store_id = any($1) or created_by = $2", [stores, userId]);
      }
      if (userId) await pg.query("delete from profiles where id=$1", [userId]);
      if (stores.length) await pg.query("delete from stores where id = any($1)", [stores]);
      if (userId) await admin.auth.admin.deleteUser(userId);
      const left = (await pg.query("select (select count(*) from stores where name like 'E2E %')::int s, (select count(*) from auth.users where email like 'e2e-owner-%@example.invalid')::int u")).rows[0];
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
