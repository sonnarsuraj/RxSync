/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/month-review.ts.   Run: node scripts/test-month-review.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const r = load("src/lib/month-review.ts");

// "now" = 27 Oct 2026, 15:00 IST (= 09:30 UTC)
const now = new Date("2026-10-27T09:30:00Z");
const w = r.monthWindow(now);
eq("month key", w.monthKey, "2026-10");
eq("elapsed days includes today", w.elapsedDays, 27);
eq("days in October", w.totalDays, 31);
eq("month starts at 00:00 IST on the 1st", w.start.toISOString(), "2026-09-30T18:30:00.000Z");
eq("previous month starts at 00:00 IST on 1 Sep", w.prevStart.toISOString(), "2026-08-31T18:30:00.000Z");
eq("same moment last month (26 days 15 hours into September)", w.prevSameEnd.toISOString(), "2026-09-27T09:30:00.000Z");

// month-end clamp: on 31 Oct the matching point in a 30-day September is past its end -> clamped to October's start
const last = r.monthWindow(new Date("2026-10-31T17:00:00Z"));
eq("comparison window never runs into this month", last.prevSameEnd.getTime() <= last.start.getTime(), true);

const sale = (iso, total) => ({ sale_date: iso, total });
// 00:30 IST on 1 Oct is 19:00 UTC on 30 Sep: still October for the shop
const review = r.buildMonthReview({
  now,
  sales: [
    sale("2026-09-30T19:00:00Z", 100), // 00:30 IST 1 Oct  -> this month
    sale("2026-10-05T06:00:00Z", 250.5), // this month
    sale("2026-10-05T07:00:00Z", 49.5), // same day
    sale("2026-10-20T06:00:00Z", 100), // this month, another day
    sale("2026-09-10T06:00:00Z", 200), // last month, inside the same stretch
    sale("2026-09-29T06:00:00Z", 999), // last month, AFTER the matching point -> ignored
    sale("2026-08-20T06:00:00Z", 555), // two months ago -> ignored
  ],
  credits: [{ amount: -500 }, { amount: -300 }, { amount: 200 }], // 800 received, 200 reversed
  newCustomers: 4,
});
eq("sales this month", review.sales, 500);
eq("bills this month", review.bills, 4);
eq("distinct days billed (1st, 5th, 20th)", review.daysBilled, 3);
eq("same stretch last month", review.prevSales, 200);
eq("change vs same stretch", review.changePct, 150);
eq("udhaar collected is net of reversals", review.udhaarCollected, 600);
eq("new customers passed through", review.newCustomers, 4);

eq("nothing last month -> no percentage", r.buildMonthReview({ now, sales: [sale("2026-10-05T06:00:00Z", 100)], credits: [], newCustomers: 0 }).changePct, null);
eq("reversal larger than payments never goes negative", r.buildMonthReview({ now, sales: [], credits: [{ amount: 300 }], newCustomers: 0 }).udhaarCollected, 0);
const empty = r.buildMonthReview({ now, sales: [], credits: [], newCustomers: 0 });
eq("empty month", [empty.sales, empty.bills, empty.daysBilled, empty.changePct, empty.udhaarCollected], [0, 0, 0, null, 0]);
eq("bad rows are skipped, not counted", r.buildMonthReview({ now, sales: [sale("2026-10-05T06:00:00Z", "abc"), sale("not a date", 50)], credits: [], newCustomers: 0 }).bills, 0);

done();
