/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Throwaway QA store for browser/DB testing against the shared database. State files live in .qa/ (git-ignored).
//   node scripts/qa/store.cjs up <name>     create store + owner login + sample data; prints credentials, writes .qa/<name>.json
//   node scripts/qa/store.cjs down <name>   delete EVERYTHING that belongs to that store (generic: every public table with a
//                                           store_id column, plus sale_items/ledger children, the profile and the auth user)
//   node scripts/qa/store.cjs down-all      delete every QA store/user created by this tool (names starting "QA ")
// Sample data: 5 medicines (1 Rx, 2 low stock, 1 expiring in 20d, 1 in the 31-90d return window), 2 udhaar customers,
// ~190 bills over 40 days at varied hours/modes, 3 Rx bills (one complete, one without doctor, one without reg no).
const fs = require("fs");
const path = require("path");
const root = process.cwd();
const req = (m) => require(path.join(root, "node_modules", m));
const { Client } = req("pg");
const { createClient } = req("@supabase/supabase-js");
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env"), "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const qaDir = path.join(root, ".qa");
fs.mkdirSync(qaDir, { recursive: true });

async function wipeStore(pg, admin, st) {
  await pg.query("begin");
  await pg.query("set local session_replication_role = replica"); // skip triggers + FK checks: order doesn't matter
  const sid = st.storeId;
  await pg.query("delete from sale_items where sale_id in (select id from sales where store_id=$1)", [sid]).catch(() => {});
  // Child tables with no store_id of their own: without these a teardown leaves orphan rows behind (FK checks are off above).
  for (const [child, fk, parent] of [["purchase_items", "purchase_id", "purchases"], ["purchase_return_items", "purchase_return_id", "purchase_returns"], ["sale_return_items", "sale_return_id", "sale_returns"]]) {
    await pg.query(`delete from public."${child}" where "${fk}" in (select id from public."${parent}" where store_id=$1)`, [sid]).catch(() => {});
  }
  const tables = (await pg.query(
    "select table_name from information_schema.columns where table_schema='public' and column_name='store_id' and table_name not in ('profiles','stores') and table_name in (select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE')",
  )).rows.map((r) => r.table_name);
  for (const t of tables) await pg.query(`delete from public."${t}" where store_id=$1`, [sid]).catch(() => {});
  if (st.userId) await pg.query("delete from profiles where id=$1", [st.userId]).catch(() => {});
  await pg.query("delete from profiles where store_id=$1", [sid]).catch(() => {});
  await pg.query("delete from stores where id=$1", [sid]);
  await pg.query("commit");
  if (st.userId) await admin.auth.admin.deleteUser(st.userId).catch(() => {});
}

(async () => {
  const [cmd, name] = process.argv.slice(2);
  const pg = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const q = async (sql, p) => (await pg.query(sql, p)).rows;
  const file = (n) => path.join(qaDir, `${n}.json`);

  if (cmd === "down") {
    const st = JSON.parse(fs.readFileSync(file(name), "utf8"));
    await wipeStore(pg, admin, st);
    fs.unlinkSync(file(name));
    console.log("removed", name);
    await pg.end();
    return;
  }
  if (cmd === "down-all") {
    for (const f of fs.readdirSync(qaDir).filter((x) => x.endsWith(".json") && !x.startsWith("i18n"))) {
      const st = JSON.parse(fs.readFileSync(path.join(qaDir, f), "utf8"));
      if (!st.storeId) continue;
      await wipeStore(pg, admin, st).catch((e) => console.log("skip", f, e.message));
      fs.unlinkSync(path.join(qaDir, f));
    }
    const orphans = await q("select id, name from stores where name like 'QA %(temp)'");
    for (const o of orphans) await wipeStore(pg, admin, { storeId: o.id }).catch((e) => console.log("orphan", o.name, e.message));
    const users = await q("select id from auth.users where email like 'e2e-qa-%'");
    for (const u of users) { await q("delete from profiles where id=$1", [u.id]).catch(() => {}); await admin.auth.admin.deleteUser(u.id).catch(() => {}); }
    console.log("removed all QA stores/users");
    await pg.end();
    return;
  }
  if (cmd !== "up" || !name) throw new Error("usage: up|down <name> | down-all");

  const stamp = Date.now();
  const email = `e2e-qa-${name}-${stamp}@example.invalid`;
  const password = `Tmp-${stamp}-Aa1!`;
  const storeId = Number((await q("insert into stores(name) values ($1) returning id", [`QA ${name} (temp)`]))[0].id);
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const userId = created.data.user.id;
  fs.writeFileSync(file(name), JSON.stringify({ storeId, userId, email, password, name }));
  await q("insert into profiles(id, store_id, role, full_name, is_active) values ($1,$2,'owner','QA Owner',true) on conflict (id) do update set store_id=excluded.store_id, role='owner', is_active=true", [userId, storeId]);

  const med = async (n, price, rx, reorder) =>
    Number((await q("insert into medicines(store_id,name,selling_price,gst_percent,unit_label,pack_size,prescription_required,reorder_level) values ($1,$2,$3,12,'strip',10,$4,$5) returning id", [storeId, n, price, rx, reorder]))[0].id);
  const batch = async (m, no, qty, days) =>
    Number((await q("insert into medicine_batches(store_id,medicine_id,batch_no,expiry_date,quantity_on_hand,mrp,purchase_price) values ($1,$2,$3,current_date + $4::int,$5,$6,$7) returning id", [storeId, m, no, days, qty, 100, 60]))[0].id);
  const m1 = await med("Pantoprazole 40mg", 120, false, 20);
  const m2 = await med("Augmentin 625 Duo", 220, true, 10);
  const m3 = await med("Glycomet GP2", 95, true, 20);
  const m4 = await med("Telma 40", 140, false, 30);
  const m5 = await med("Ecosprin AV 75", 85, false, 15);
  const meds = [[m1, await batch(m1, "P1", 200, 400), 120], [m2, await batch(m2, "A1", 4, 300), 220], [m3, await batch(m3, "G1", 80, 75), 95], [m4, await batch(m4, "T1", 60, 20), 140], [m5, await batch(m5, "E1", 2, 200), 85]];
  const c1 = Number((await q("insert into customers(store_id,name,phone,credit_balance) values ($1,'Suraj Sonnar','9876543210',140) returning id", [storeId]))[0].id);
  const c2 = Number((await q("insert into customers(store_id,name,phone,credit_balance) values ($1,'Ramesh Patel','9123456780',2500) returning id", [storeId]))[0].id);

  let n = 0;
  const sale = async (daysAgo, hourIst, mode, withRx, customerId, doctor) => {
    n++;
    const mm = meds[withRx ? 1 : n % 5 === 1 ? 0 : 3];
    const total = Math.round(mm[2] * 2 * 1.12 * 100) / 100;
    const when = new Date(Date.now() - daysAgo * 864e5);
    when.setUTCHours(hourIst - 5, 30, 0, 0);
    if (daysAgo === 0 && when.getTime() > Date.now()) when.setTime(Date.now() - 600000);
    const paid = mode === "credit" ? 0 : total;
    const s = await q(
      "insert into sales(store_id,sale_number,user_id,sale_date,subtotal,cgst_amount,sgst_amount,total,amount_paid,payment_mode,status,customer_id,doctor_name,doctor_reg_no) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'completed',$11,$12,$13) returning id",
      [storeId, `Q-${stamp}-${n}`, userId, when.toISOString(), Math.round(mm[2] * 2 * 100) / 100, Math.round(mm[2] * 0.12 * 100) / 100, Math.round(mm[2] * 0.12 * 100) / 100, total, paid, mode, customerId, doctor?.[0] ?? null, doctor?.[1] ?? null],
    );
    await q("insert into sale_items(sale_id,medicine_id,batch_id,quantity,unit_price) values ($1,$2,$3,2,$4)", [s[0].id, mm[0], mm[1], mm[2]]);
  };
  const modes = ["cash", "cash", "upi", "cash", "upi", "credit"];
  for (let d = 0; d < 40; d++) {
    const per = d === 0 ? 8 : 3 + (d % 4);
    for (let i = 0; i < per; i++) {
      const hour = [10, 11, 11, 12, 18, 19, 19, 20, 14, 16][(d + i) % 10];
      await sale(d, hour, modes[(d + i) % 6], false, (d + i) % 6 === 5 ? c1 : null);
    }
  }
  await sale(1, 19, "cash", true, null, ["Dr. Joshi", "MH-12345"]);
  await sale(2, 18, "upi", true, null, null);
  await sale(3, 11, "cash", true, c2, ["Dr. Patil", null]);
  console.log(JSON.stringify({ name, storeId, email, password }));
  await pg.end();
})().catch((e) => { console.error("FAIL", e.message); process.exit(1); });
