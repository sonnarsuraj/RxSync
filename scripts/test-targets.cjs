/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/targets.ts.  Run: node scripts/test-targets.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const t = load("src/lib/targets.ts");
const { eq, done } = makeEq();

eq("ist date key near midnight", t.istDateKey(new Date("2026-10-31T19:00:00Z")), "2026-11-01");
eq("ist date key before midnight", t.istDateKey(new Date("2026-10-31T18:00:00Z")), "2026-10-31");
eq("month start key", t.monthStartKey(new Date("2026-10-31T19:00:00Z")), "2026-11-01");
eq("days in month", [t.daysInMonth("2026-02-01"), t.daysInMonth("2028-02-01"), t.daysInMonth("2026-10-01"), t.daysInMonth("2026-11-01")], [28, 29, 31, 30]);
eq("month range utc", t.monthRangeUtc("2026-10-01"), { startIso: "2026-09-30T18:30:00.000Z", endIso: "2026-10-31T18:30:00.000Z" });
eq("month range december", t.monthRangeUtc("2026-12-01").endIso, "2026-12-31T18:30:00.000Z");
eq("is month key", [t.isMonthKey("2026-10-01"), t.isMonthKey("2026-10-02"), t.isMonthKey("2026-13-01"), t.isMonthKey(5)], [true, false, false, false]);
eq("parse amount", [t.parseTargetAmount("1,50,000"), t.parseTargetAmount("₹ 2500.5"), t.parseTargetAmount("Rs 100")], [150000, 2500.5, 100]);
eq("parse rejects junk", [t.parseTargetAmount(""), t.parseTargetAmount("0"), t.parseTargetAmount("-5"), t.parseTargetAmount("1e5"), t.parseTargetAmount("12.345"), t.parseTargetAmount("abc")], [null, null, null, null, null, null]);

// Mid-month, on pace: target 31000, day 10 of 31 -> expected 10000
const onPace = t.computeTargetProgress({ target: 31000, achieved: 10000, monthKey: "2026-10-01", todayKey: "2026-10-10" });
eq("on pace", [onPace.elapsedDays, onPace.expectedByNow, onPace.paceDiff, onPace.onTrack], [10, 10000, 0, true]);
eq("projection", onPace.projected, 31000);
eq("pct", onPace.pct, 32.3);
eq("remaining + daily needed", [onPace.remaining, onPace.dailyNeeded], [21000, 954.55]); // 22 days left including today (10..31)

const behind = t.computeTargetProgress({ target: 31000, achieved: 7000, monthKey: "2026-10-01", todayKey: "2026-10-10" });
eq("behind by 3000", [behind.onTrack, behind.paceDiff], [false, -3000]);
eq("behind projection", behind.projected, 21700);

const ahead = t.computeTargetProgress({ target: 31000, achieved: 12000, monthKey: "2026-10-01", todayKey: "2026-10-10" });
eq("ahead", [ahead.onTrack, ahead.paceDiff], [true, 2000]);

const hit = t.computeTargetProgress({ target: 10000, achieved: 12500, monthKey: "2026-10-01", todayKey: "2026-10-20" });
eq("target hit: no remaining, no daily need, pct over 100", [hit.remaining, hit.dailyNeeded, hit.pct], [0, null, 125]);

const first = t.computeTargetProgress({ target: 31000, achieved: 0, monthKey: "2026-10-01", todayKey: "2026-10-01" });
eq("first day: elapsed 1, daily needed spreads over all days", [first.elapsedDays, first.expectedByNow, first.dailyNeeded], [1, 1000, 1000]);

const future = t.computeTargetProgress({ target: 30000, achieved: 0, monthKey: "2026-11-01", todayKey: "2026-10-22" });
eq("future month: nothing elapsed", [future.elapsedDays, future.expectedByNow, future.projected, future.monthOver, future.dailyNeeded], [0, 0, 0, false, 1000]);

const over = t.computeTargetProgress({ target: 30000, achieved: 20000, monthKey: "2026-09-01", todayKey: "2026-10-22" });
eq("past month: whole month elapsed, over", [over.elapsedDays, over.monthOver, over.onTrack, over.paceDiff, over.dailyNeeded], [30, true, false, -10000, null]);

const last = t.computeTargetProgress({ target: 31000, achieved: 30000, monthKey: "2026-10-01", todayKey: "2026-10-31" });
eq("last day: need all remaining today", [last.dailyNeeded, last.projected], [1000, 30000]);

const zero = t.computeTargetProgress({ target: 0, achieved: 100, monthKey: "2026-10-01", todayKey: "2026-10-05" });
eq("zero target does not divide by zero", [zero.pct, zero.onTrack, zero.dailyNeeded], [0, true, null]);
done();
