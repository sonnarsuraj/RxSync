/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/cheques.ts.   npm run test:cheques
const { load, makeEq } = require("./_accounts-load.cjs");
const c = load("src/lib/cheques.ts");
const { eq, done } = makeEq();

const today = "2026-10-22";
eq("todayKey IST rollover", c.todayKey(new Date("2026-10-22T19:00:00Z")), "2026-10-23");
eq("daysBetween forward", c.daysBetween("2026-10-22", "2026-10-29"), 7);
eq("daysBetween back", c.daysBetween("2026-10-22", "2026-10-20"), -2);
eq("daysBetween across month", c.daysBetween("2026-10-30", "2026-11-02"), 3);

eq("bucket overdue", c.dueBucket({ status: "pending", cheque_date: "2026-10-21" }, today), "overdue");
eq("bucket today", c.dueBucket({ status: "pending", cheque_date: "2026-10-22" }, today), "today");
eq("bucket day 7 is this week", c.dueBucket({ status: "pending", cheque_date: "2026-10-29" }, today), "thisWeek");
eq("bucket day 8 later", c.dueBucket({ status: "pending", cheque_date: "2026-10-30" }, today), "later");
eq("deposited is closed for chips", c.dueBucket({ status: "deposited", cheque_date: "2026-10-01" }, today), "closed");
eq("cleared closed", c.dueBucket({ status: "cleared", cheque_date: "2026-10-01" }, today), "closed");
eq("isOpen pending", c.isOpen("pending"), true);
eq("isOpen bounced", c.isOpen("bounced"), false);

const rows = [
  { id: 1, direction: "received", status: "pending", amount: "1000.50", cheque_date: "2026-10-20" }, // overdue
  { id: 2, direction: "received", status: "pending", amount: 2000, cheque_date: "2026-10-24" }, // this week
  { id: 3, direction: "issued", status: "pending", amount: 500, cheque_date: "2026-10-22" }, // today
  { id: 4, direction: "issued", status: "deposited", amount: 700, cheque_date: "2026-10-10" },
  { id: 5, direction: "received", status: "cleared", amount: 300, cheque_date: "2026-10-01" },
  { id: 6, direction: "received", status: "bounced", amount: 150, cheque_date: "2026-10-02" },
  { id: 7, direction: "issued", status: "cancelled", amount: 9999, cheque_date: "2026-10-02" },
  { id: 8, direction: "issued", status: "pending", amount: 50, cheque_date: "2026-12-01" },
];
const ids = (xs) => xs.map((r) => r.id);
eq("filter all", ids(c.filterCheques(rows, {}, today)), [1, 2, 3, 4, 5, 6, 7, 8]);
eq("filter received", ids(c.filterCheques(rows, { direction: "received" }, today)), [1, 2, 5, 6]);
eq("filter issued pending", ids(c.filterCheques(rows, { direction: "issued", status: "pending" }, today)), [3, 8]);
eq("filter overdue", ids(c.filterCheques(rows, { due: "overdue" }, today)), [1]);
eq("filter this week includes today", ids(c.filterCheques(rows, { due: "thisWeek" }, today)), [2, 3]);
eq("filter status all + direction all", ids(c.filterCheques(rows, { direction: "all", status: "all", due: "all" }, today)).length, 8);
eq("chip counts", c.chipCounts(rows, today), { overdue: 1, thisWeek: 2 });

const t = c.totalsByDirection(rows);
eq("received totals", t.received, { pending: 3000.5, deposited: 0, cleared: 300, bounced: 150, open: 3000.5, count: 4 });
eq("issued totals ignore cancelled", t.issued, { pending: 550, deposited: 700, cleared: 0, bounced: 0, open: 1250, count: 3 });
eq("totals unknown direction ignored", c.totalsByDirection([{ direction: "x", status: "pending", amount: 5, cheque_date: today }]).received.count, 0);

eq("pending -> cleared ok", c.canMoveStatus("pending", "cleared"), true);
eq("cleared is final", c.nextStatuses("cleared"), []);
eq("bounced can be re-presented", c.canMoveStatus("bounced", "deposited"), true);
eq("cannot jump cleared -> pending", c.canMoveStatus("cleared", "pending"), false);
eq("unknown status has no moves", c.nextStatuses("zzz"), []);

eq(
  "csv row",
  c.chequeCsvRows([{ direction: "received", party_name: "Ram", party_type: "customer", cheque_no: "00123", bank: null, cheque_date: "2026-10-30", amount: "10", status: "pending", notes: null }])[0],
  ["received", "Ram", "customer", "00123", "", "2026-10-30", "10.00", "pending", ""],
);
eq("csv header width", c.CHEQUE_CSV_HEADER.length, 9);

done();
