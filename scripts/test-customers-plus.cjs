/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// DB/RLS + server-action test for customers plus (profile fields, promises, health services).
// Needs two QA stores:  node scripts/qa/store.cjs up qa-f   and   up qa-f2   (remove with `down` afterwards).
// Signs in as the qa-f owner through supabase-js so row-level security applies exactly as in production.
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const req = (m) => require(path.join(root, "node_modules", m));
const ts = req("typescript");
const { createClient: mk } = req("@supabase/supabase-js");
const { Client } = req("pg");

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const qa = (n) => JSON.parse(fs.readFileSync(path.join(root, ".qa", `${n}.json`), "utf8"));
const A = qa("qa-f");
const B = qa("qa-f2");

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
    if (id === "@/lib/auth/get-profile") return { getCurrentProfile: async () => state.profile, canSetOpeningBalance: () => true };
    if (id === "@/lib/audit") return { logAuditEvent: async (a) => state.audits.push(a) };
    if (id.startsWith("@/")) return load(id.slice(2) + ".ts");
    return require(id);
  };
  new Function("module", "exports", "require", js)(mod, mod.exports, localRequire);
  return mod.exports;
}

let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`); };

async function signedClient(c) {
  const anon = mk(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const s = await anon.auth.signInWithPassword({ email: c.email, password: c.password });
  if (s.error) throw new Error("signIn: " + s.error.message);
  return mk(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${s.data.session.access_token}` } },
  });
}

(async () => {
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  try {
    const a = await signedClient(A);
    const b = await signedClient(B);
    state.client = a;
    state.profile = { id: A.userId, store_id: A.storeId, role: "owner", full_name: "QA", is_active: true };
    const cust = load("lib/actions/customers.ts");
    const plus = load("lib/actions/customers-plus.ts");

    // ---- profile fields through the real create/update actions
    const fd = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
    let r = await cust.createCustomer({}, fd({ name: "Plus Customer", phone: "9811111111", allergies: "Penicillin", conditions: "Diabetes", dateOfBirth: "1985-03-14", profileNotes: "Prefers evening" }));
    check("create customer with profile", r.success && typeof r.success === "object", JSON.stringify(r));
    const cid = r.success.id;
    let row = (await a.from("customers").select("allergies, conditions, date_of_birth, profile_notes").eq("id", cid).single()).data;
    check("profile columns saved", row.allergies === "Penicillin" && row.conditions === "Diabetes" && row.date_of_birth === "1985-03-14" && row.profile_notes === "Prefers evening", JSON.stringify(row));
    r = await cust.updateCustomer(cid, {}, fd({ name: "Plus Customer", phone: "9811111111", allergies: "", conditions: "BP", dateOfBirth: "2999-01-01", profileNotes: "" }));
    row = (await a.from("customers").select("allergies, conditions, date_of_birth, profile_notes").eq("id", cid).single()).data;
    check("update clears allergies, sets conditions, rejects future DOB", r.success === true && row.allergies === null && row.conditions === "BP" && row.date_of_birth === null && row.profile_notes === null, JSON.stringify([r, row]));
    r = await cust.updateCustomer(cid, {}, fd({ name: "Plus Customer", phone: "9811111111" }));
    row = (await a.from("customers").select("conditions").eq("id", cid).single()).data;
    check("update without profile fields leaves them alone", r.success === true && row.conditions === "BP");
    r = await cust.updateCustomer(cid, {}, fd({ name: "Plus Customer", phone: "9811111111", allergies: "x".repeat(501) }));
    check("allergies over 500 chars rejected", !r.success && r.error, JSON.stringify(r));

    // ---- promises
    const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86400000).toISOString().slice(0, 10);
    r = await plus.addPromise({ customerId: cid, amount: 500, promisedOn: day(3), note: "after salary" });
    check("add promise", r.success === true, JSON.stringify(r));
    const pid = r.id;
    check("past-date promise refused", (await plus.addPromise({ customerId: cid, amount: 10, promisedOn: day(-2) })).error === "pastDate");
    check("zero amount refused", (await plus.addPromise({ customerId: cid, amount: 0, promisedOn: day(1) })).success === false);
    r = await plus.setPromiseStatus(pid, "kept");
    let p = (await a.from("customer_promises").select("status, resolved_at, store_id").eq("id", pid).single()).data;
    check("mark kept sets resolved_at", r.success && p.status === "kept" && p.resolved_at && p.store_id === A.storeId, JSON.stringify(p));
    await plus.setPromiseStatus(pid, "pending");
    p = (await a.from("customer_promises").select("status, resolved_at").eq("id", pid).single()).data;
    check("reopen clears resolved_at", p.status === "pending" && p.resolved_at === null);
    check("audit rows written", state.audits.filter((x) => x.action.startsWith("customer.promise")).length >= 3);

    // ---- health services
    r = await plus.addHealthService({ customerId: cid, serviceType: "bp", reading: "120/80", chargedAmount: 20 });
    check("health service for listed customer", r.success === true, JSON.stringify(r));
    const hid = r.id;
    r = await plus.addHealthService({ customerName: "Walk In", serviceType: "sugar", reading: "110", chargedAmount: 30 });
    check("health service free-text name", r.success === true);
    check("needs a customer or name", (await plus.addHealthService({ serviceType: "bp" })).error === "needCustomer");
    check("bad service type refused", (await plus.addHealthService({ customerName: "X", serviceType: "xray" })).success === false);
    check("negative charge refused", (await plus.addHealthService({ customerName: "X", serviceType: "bp", chargedAmount: -5 })).success === false);
    const hs = (await a.from("health_service_log").select("customer_name, charged_amount, store_id").eq("store_id", A.storeId)).data;
    check("rows stored with names and store", hs.length === 2 && hs.some((x) => x.customer_name === "Plus Customer") && hs.every((x) => x.store_id === A.storeId), JSON.stringify(hs));

    // ---- cross-store isolation (RLS), signed in as the qa-f2 owner
    const seeB = await b.from("customer_promises").select("id");
    const seeBh = await b.from("health_service_log").select("id");
    check("other store cannot read promises or health log", (seeB.data ?? []).length === 0 && (seeBh.data ?? []).length === 0, JSON.stringify([seeB, seeBh]));
    const ins = await b.from("customer_promises").insert({ store_id: A.storeId, customer_id: cid, promised_amount: 5, promised_on: day(1) });
    check("other store cannot insert into our store", !!ins.error);
    const insOwn = await b.from("customer_promises").insert({ store_id: B.storeId, customer_id: cid, promised_amount: 5, promised_on: day(1) });
    check("promise for another store's customer refused by trigger", !!insOwn.error, JSON.stringify(insOwn));
    const insH = await b.from("health_service_log").insert({ store_id: B.storeId, customer_id: cid, service_type: "bp" });
    check("health row pointing at another store's customer refused", !!insH.error);
    const upd = await b.from("customer_promises").update({ status: "cancelled" }).eq("id", pid).select();
    check("other store cannot update our promise", (upd.data ?? []).length === 0);
    const del = await b.from("health_service_log").delete().eq("id", hid).select();
    check("other store cannot delete our health row", (del.data ?? []).length === 0);
    state.client = b;
    state.profile = { id: B.userId, store_id: B.storeId, role: "owner", full_name: "QA2", is_active: true };
    check("setPromiseStatus on another store's promise fails", (await plus.setPromiseStatus(pid, "cancelled")).success === false);
    state.client = a;
    state.profile = { id: A.userId, store_id: A.storeId, role: "owner", full_name: "QA", is_active: true };
    check("our promise untouched", (await a.from("customer_promises").select("status").eq("id", pid).single()).data.status === "pending");

    // ---- staff may add but not delete health rows (action level) ; anon sees nothing
    state.profile = { ...state.profile, role: "staff" };
    check("staff can add health service", (await plus.addHealthService({ customerName: "Staff Entry", serviceType: "weight", reading: "70", chargedAmount: 0 })).success === true);
    check("staff cannot delete health service", (await plus.deleteHealthService(hid)).error === "forbidden");
    state.profile = { ...state.profile, role: "owner" };
    check("owner deletes health service", (await plus.deleteHealthService(hid)).success === true);
    const anon = mk(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    const an = await anon.from("customer_promises").select("id");
    check("anon cannot read promises", !!an.error || (an.data ?? []).length === 0);

    // ---- deleting a customer cascades promises, nulls health rows (service role via pg)
    await pg.query("delete from customers where id=$1", [cid]);
    check("customer delete cascades promises", Number((await pg.query("select count(*)::int n from customer_promises where customer_id=$1", [cid])).rows[0].n) === 0);
  } catch (e) {
    check("test crashed", false, e.stack || String(e));
  } finally {
    await pg.end();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
