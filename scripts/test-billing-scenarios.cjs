/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Run: npm run test:billing
// Compiles the REAL src/lib/plans.ts + billing-quote-core.ts and runs a table of billing situations.
const fs = require("fs");
const path = require("path");
const repo = path.join(__dirname, "..");
const ts = require(path.join(repo, "node_modules", "typescript"));
const out = path.join(require("os").tmpdir(), "rxsync-billing-test");
fs.mkdirSync(out, { recursive: true });
for (const f of ["plans", "billing-quote-core"]) {
  const src = fs.readFileSync(path.join(repo, "src/lib", f + ".ts"), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  fs.writeFileSync(path.join(out, f + ".js"), js);
}
const { computeBillingState, isBlocked } = require(path.join(out, "billing-quote-core.js"));
const { minimumChargePaise } = require(path.join(out, "plans.js"));

const TODAY = "2026-10-15";
const day = (n) => new Date(Date.UTC(2026, 9, 15 + n)).toISOString().slice(0, 10);
const pro = (term, paidUntil, extra = {}) => ({ plan: "pro", plan_term: term, subscription_status: "active", paid_until: paidUntil, is_active: true, closed_at: null, ...extra });
const pay = (amount, start, end) => ({ amount, period_start: start, period_end: end });

let failed = 0;
function check(name, cond, detail) {
  if (!cond) failed++;
  console.log((cond ? "PASS " : "FAIL ") + name + (detail ? "  -> " + detail : ""));
}
const fmt = (q) => (isBlocked(q) ? "blocked:" + q.reason : `${q.kind} Rs${q.amountPaise / 100} (list ${q.listPaise / 100}, credit ${q.creditPaise / 100}) ${q.startDate}..${q.endDate}`);

// 1 trial / free
let s = computeBillingState({ plan: "free", plan_term: null, subscription_status: "trial", paid_until: null, is_active: true, closed_at: null }, null, TODAY);
check("trial: 6m is new, full price from today", s.quotes["6m"].kind === "new" && s.quotes["6m"].amountPaise === 399900 && s.quotes["6m"].startDate === TODAY, fmt(s.quotes["6m"]));
check("trial: 12m is new, full price", s.quotes["12m"].kind === "new" && s.quotes["12m"].amountPaise === 599900, fmt(s.quotes["12m"]));
check("trial: 12m end is exactly 12 months out", s.quotes["12m"].endDate === "2027-10-15", s.quotes["12m"].endDate);

// 2 paid 6m, half used -> upgrade with credit
s = computeBillingState(pro("6m", day(91)), pay(3999, day(-91), day(91)), TODAY);
let q = s.quotes["12m"];
check("6m active: upgrade offered with credit", !isBlocked(q) && q.kind === "upgrade" && q.creditPaise > 0, fmt(q));
check("6m active: upgrade pays list minus credit", !isBlocked(q) && q.amountPaise === q.listPaise - q.creditPaise, fmt(q));
check("6m active: upgrade starts today, ends in 12 months", !isBlocked(q) && q.startDate === TODAY && q.endDate === "2027-10-15");
check("6m active: upgrade never below the floor", !isBlocked(q) && q.amountPaise >= minimumChargePaise("12m"), "floor " + minimumChargePaise("12m") / 100);
check("6m active: renew 6m stacks after current end", !isBlocked(s.quotes["6m"]) && s.quotes["6m"].kind === "renew" && s.quotes["6m"].startDate === day(91), fmt(s.quotes["6m"]));

// 3 paid 6m on day one -> biggest credit, still above floor
s = computeBillingState(pro("6m", day(182)), pay(3999, TODAY, day(182)), TODAY);
q = s.quotes["12m"];
check("6m day one: credit is nearly the whole price, charge >= floor", !isBlocked(q) && q.amountPaise >= minimumChargePaise("12m"), fmt(q));

// 4 paid 6m, almost over -> small credit
s = computeBillingState(pro("6m", day(3)), pay(3999, day(-179), day(3)), TODAY);
q = s.quotes["12m"];
check("6m nearly over: tiny credit, near full price", !isBlocked(q) && q.creditPaise < 10000 && q.amountPaise > 580000, fmt(q));

// 5 stacked ahead -> upgrade blocked
s = computeBillingState(pro("6m", day(300)), pay(3999, day(118), day(300)), TODAY);
check("6m with >6 months ahead: upgrade blocked (too_early)", isBlocked(s.quotes["12m"]) && s.quotes["12m"].reason === "too_early", fmt(s.quotes["12m"]));

// 6 12m active
s = computeBillingState(pro("12m", day(200)), null, TODAY);
check("12m active: 6m blocked as downgrade", isBlocked(s.quotes["6m"]) && s.quotes["6m"].reason === "downgrade", fmt(s.quotes["6m"]));
check("12m active: 12m is renew stacked", !isBlocked(s.quotes["12m"]) && s.quotes["12m"].kind === "renew" && s.quotes["12m"].startDate === day(200), fmt(s.quotes["12m"]));

// 7 manual grant / no expiry
s = computeBillingState(pro(null, null), null, TODAY);
check("manual pro, no expiry: nothing to buy", isBlocked(s.quotes["6m"]) && isBlocked(s.quotes["12m"]) && s.quotes["12m"].reason === "no_expiry");
// legacy pro with expiry and no package = full access (12m): 6m blocked
s = computeBillingState(pro(null, day(40)), null, TODAY);
check("legacy pro with expiry: treated as 12m, downgrade blocked", isBlocked(s.quotes["6m"]) && s.quotes["6m"].reason === "downgrade");

// 8 expired within grace / long lapsed 12m
s = computeBillingState({ ...pro("12m", day(-3)), subscription_status: "active" }, null, TODAY);
check("12m in grace: not paid up, may buy 6m or 12m from today", !isBlocked(s.quotes["6m"]) && s.quotes["6m"].kind === "new" && s.quotes["6m"].startDate === TODAY, fmt(s.quotes["6m"]));
check("12m lapsed: 12m is new, no stacking on a past date", !isBlocked(s.quotes["12m"]) && s.quotes["12m"].startDate === TODAY);

// 9 locked
s = computeBillingState(pro("6m", day(30), { closed_at: "2026-10-01T00:00:00Z" }), null, TODAY);
check("closed by admin: locked", s.locked === true);
s = computeBillingState({ ...pro("6m", day(30)), subscription_status: "suspended" }, null, TODAY);
check("suspended: locked", s.locked === true);

// 10 odd manual payment record must not make the upgrade cheap
s = computeBillingState(pro("6m", day(150)), pay(50000, day(-32), day(150)), TODAY);
q = s.quotes["12m"];
check("absurd manual payment (Rs 50,000): credit capped, still >= floor", !isBlocked(q) && q.amountPaise >= minimumChargePaise("12m"), fmt(q));
// no payment record at all
s = computeBillingState(pro("6m", day(100)), null, TODAY);
q = s.quotes["12m"];
check("6m with no payment record: no credit, full price", !isBlocked(q) && q.creditPaise === 0 && q.amountPaise === 599900, fmt(q));

// 11 month-end clamp
s = computeBillingState({ plan: "free", plan_term: null, subscription_status: "trial", paid_until: null, is_active: true, closed_at: null }, null, "2026-08-31");
check("31 Aug + 6 months clamps to end of Feb", s.quotes["6m"].endDate === "2027-02-28", s.quotes["6m"].endDate);

// 12 floors
check("floor 6m = full price", minimumChargePaise("6m") === 399900);
check("floor 12m = 12m price - 6m price", minimumChargePaise("12m") === 200000);

console.log(failed === 0 ? "\nALL SCENARIOS PASS" : `\n${failed} SCENARIO(S) FAILED`);
process.exit(failed ? 1 : 0);
