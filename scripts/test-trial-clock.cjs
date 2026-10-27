/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/trial-clock.ts.   Run: node scripts/test-trial-clock.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const t = load("src/lib/trial-clock.ts");

const D = 86_400_000;
const created = new Date("2026-10-01T10:00:00Z");
const endOf = (c) => new Date(c.getTime() + 14 * D); // what signup sets
const at = (days) => new Date(created.getTime() + days * D);
const run = (billDay, currentEnd = endOf(created)) => {
  const r = t.trialEndAfterFirstBill({ createdAt: created, firstBillAt: at(billDay), currentEnd });
  return r === null ? null : Math.round((r.getTime() - created.getTime()) / D * 100) / 100;
};

eq("trial is 14 days, clock starts by day 7", [t.TRIAL_DAYS, t.TRIAL_START_LATEST_DAY], [14, 7]);
eq("billing on day 0: nothing changes", run(0), null);
eq("billing on day 3: ends on day 17", run(3), 17);
eq("billing on day 1.5: ends on day 15.5", run(1.5), 15.5);
eq("billing on day 7: ends on day 21", run(7), 21);
eq("billing on day 10: capped, still ends on day 21", run(10), 21);
eq("billing on day 13.9 (last day): capped at day 21", run(13.9), 21);
eq("billing after the trial ended never revives it", run(15), null);
eq("billing exactly at the end moment does not extend", run(14), null);
eq("an admin-extended trial is never shortened (ends day 40)", run(3, at(40)), null);
eq("an admin extension below the new end is lifted to it (ends day 16 -> 17)", run(3, at(16)), 17);
eq("bad dates change nothing", t.trialEndAfterFirstBill({ createdAt: new Date("x"), firstBillAt: at(3), currentEnd: endOf(created) }), null);

done();
