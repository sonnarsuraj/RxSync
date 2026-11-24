/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/date-utils.ts.   Run: node scripts/test-date-utils.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const d = load("src/lib/date-utils.ts");

// todayKeyIST: the India calendar day. The UTC date (toISOString().slice(0, 10)) lags it from 00:00 to 05:29 IST,
// which let a batch that expired "yesterday" look sellable after midnight.
eq("just before IST midnight is still the same India day", d.todayKeyIST(new Date("2026-11-24T18:29:59.999Z")), "2026-11-24");
eq("IST midnight is the next India day (UTC date still says the 24th)", d.todayKeyIST(new Date("2026-11-24T18:30:00.000Z")), "2026-11-25");
eq("05:29 IST: UTC date is yesterday, India day is today", d.todayKeyIST(new Date("2026-11-24T23:59:00.000Z")), "2026-11-25");
eq("daytime: both agree", d.todayKeyIST(new Date("2026-11-25T06:00:00.000Z")), "2026-11-25");
eq("month and year roll over on the India day", d.todayKeyIST(new Date("2026-12-31T18:30:00.000Z")), "2027-01-01");
eq("a batch expiring 2026-11-24 is expired after IST midnight", "2026-11-24" < d.todayKeyIST(new Date("2026-11-24T19:00:00.000Z")), true);

// Consistent with the existing start-of-day helper.
eq("todayKeyIST matches getStartOfTodayIST", d.todayKeyIST(new Date("2026-11-24T20:00:00.000Z")), new Date(d.getStartOfTodayIST(new Date("2026-11-24T20:00:00.000Z")).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10));

done();
