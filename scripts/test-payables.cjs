/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/payables.ts.   npm run test:payables
const { load, makeEq } = require("./_accounts-load.cjs");
const p = load("src/lib/payables.ts");
const { eq, done } = makeEq();

const now = new Date("2026-10-22T06:00:00Z");
const sup = (o) => ({ id: 1, name: "S", phone: null, payable_balance: 1000, credit_days: 30, lastPurchaseDate: "2026-09-01", ledger: [], ...o });

// FIFO: bills 1000 on Sep 1 and 500 on Oct 1; payment 1000 clears the first -> oldest unpaid is Oct 1.
const ledger = [
  { id: 1, amount: 1000, created_at: "2026-09-01T06:00:00Z" },
  { id: 2, amount: 500, created_at: "2026-10-01T06:00:00Z" },
  { id: 3, amount: -1000, created_at: "2026-10-05T06:00:00Z" },
];
const a = p.buildPayable(sup({ payable_balance: 500, ledger, credit_days: 30 }), now);
eq("oldest unpaid via FIFO", a.oldestUnpaid.slice(0, 10), "2026-10-01");
eq("age days", a.ageDays, 21);
eq("due date", a.dueDate, "2026-10-31");
eq("days to due", a.daysToDue, 9);
eq("later group", a.group, "later");

eq("overdue", p.buildPayable(sup({ credit_days: 15, ledger: [{ id: 1, amount: 1000, created_at: "2026-09-01T06:00:00Z" }] }), now).group, "overdue");
eq("overdue days negative", p.buildPayable(sup({ credit_days: 15, ledger: [{ id: 1, amount: 1000, created_at: "2026-09-01T06:00:00Z" }] }), now).daysToDue, -36);
eq("due exactly today = due7", p.buildPayable(sup({ credit_days: 21, ledger: [{ id: 1, amount: 1000, created_at: "2026-10-01T06:00:00Z" }] }), now).group, "due7");
eq("due in 7 = due7", p.buildPayable(sup({ credit_days: 28, ledger: [{ id: 1, amount: 1000, created_at: "2026-10-01T06:00:00Z" }] }), now).group, "due7");
eq("due in 8 = later", p.buildPayable(sup({ credit_days: 29, ledger: [{ id: 1, amount: 1000, created_at: "2026-10-01T06:00:00Z" }] }), now).group, "later");
eq("no credit days", p.buildPayable(sup({ credit_days: null, ledger }), now).group, "noTerms");
eq("credit 0 means due on the bill day", p.buildPayable(sup({ credit_days: 0, ledger: [{ id: 1, amount: 10, created_at: "2026-10-22T01:00:00Z" }] }), now).group, "due7");
eq("zero balance excluded", p.buildPayable(sup({ payable_balance: 0 }), now), null);
eq("advance (negative) excluded", p.buildPayable(sup({ payable_balance: -50 }), now), null);

// No ledger: falls back to last purchase date
const fb = p.buildPayable(sup({ ledger: [], lastPurchaseDate: "2026-10-12", credit_days: 5 }), now);
eq("fallback date", fb.oldestUnpaid, "2026-10-12");
eq("fallback age", fb.ageDays, 10);
eq("fallback overdue", fb.group, "overdue");
const nodate = p.buildPayable(sup({ ledger: [], lastPurchaseDate: null }), now);
eq("no date at all", [nodate.ageDays, nodate.group], [null, "noTerms"]);

// Ordering and totals
const rows = p.buildPayables(
  [
    sup({ id: 1, name: "Later", credit_days: 90, payable_balance: 100, ledger: [{ id: 1, amount: 100, created_at: "2026-10-20T00:00:00Z" }] }),
    sup({ id: 2, name: "Overdue small", credit_days: 5, payable_balance: 50, ledger: [{ id: 1, amount: 50, created_at: "2026-09-01T00:00:00Z" }] }),
    sup({ id: 3, name: "Overdue big", credit_days: 5, payable_balance: 900, ledger: [{ id: 1, amount: 900, created_at: "2026-09-01T00:00:00Z" }] }),
    sup({ id: 4, name: "None", credit_days: null, payable_balance: 70 }),
    sup({ id: 5, name: "Zero", payable_balance: 0 }),
  ],
  now,
);
eq("order", rows.map((r) => r.name), ["Overdue big", "Overdue small", "Later", "None"]);
const t = p.payableTotals(rows);
eq("total", t.total, 1120);
eq("overdue bucket", t.byGroup.overdue, { count: 2, amount: 950 });
eq("noTerms bucket", t.byGroup.noTerms, { count: 1, amount: 70 });
eq("csv width", p.payablesCsvRows(rows)[0].length, p.PAYABLES_CSV_HEADER.length);
eq("csv status", p.payablesCsvRows(rows)[0][8], "overdue");

eq("parse blank", p.parseCreditDays("  "), { ok: true, value: null });
eq("parse 30", p.parseCreditDays("30"), { ok: true, value: 30 });
eq("parse 0", p.parseCreditDays("0"), { ok: true, value: 0 });
eq("parse 365", p.parseCreditDays("365"), { ok: true, value: 365 });
eq("parse 366 invalid", p.parseCreditDays("366"), { ok: false });
eq("parse -1 invalid", p.parseCreditDays("-1"), { ok: false });
eq("parse 1.5 invalid", p.parseCreditDays("1.5"), { ok: false });
eq("parse text invalid", p.parseCreditDays("abc"), { ok: false });

done();
