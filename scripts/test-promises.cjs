/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
const { load, makeEq } = require("./_ts-load.cjs");
const { effectiveStatus, promiseBucket, groupPromises, sumPromised, todayKeyIST, daysBetween } = load("src/lib/promises.ts");
const { buildCustomerAlertText, hasCustomerAlert } = load("src/lib/customer-alerts.ts");
const { eq, done } = makeEq();

const today = "2026-10-22";
eq("pending past due reads as missed", effectiveStatus("pending", "2026-10-21", today), "missed");
eq("pending due today stays pending", effectiveStatus("pending", "2026-10-22", today), "pending");
eq("pending future stays pending", effectiveStatus("pending", "2026-10-23", today), "pending");
eq("kept past due stays kept", effectiveStatus("kept", "2026-01-01", today), "kept");
eq("cancelled past due stays cancelled", effectiveStatus("cancelled", "2026-01-01", today), "cancelled");
eq("explicit missed stays missed", effectiveStatus("missed", "2027-01-01", today), "missed");
eq("bucket overdue", promiseBucket("2026-10-21", today), "overdue");
eq("bucket today", promiseBucket("2026-10-22", today), "today");
eq("bucket upcoming", promiseBucket("2026-10-30", today), "upcoming");
eq("bucket handles timestamp strings", promiseBucket("2026-10-22T00:00:00", today), "today");

const rows = [
  { id: 1, status: "pending", promised_on: "2026-10-25", promised_amount: 100 },
  { id: 2, status: "pending", promised_on: "2026-10-20", promised_amount: 50 },
  { id: 3, status: "kept", promised_on: "2026-10-20", promised_amount: 999 },
  { id: 4, status: "pending", promised_on: "2026-10-22", promised_amount: "75.50" },
  { id: 5, status: "pending", promised_on: "2026-10-15", promised_amount: 10 },
  { id: 6, status: "pending", promised_on: "2026-10-22", promised_amount: 200 },
  { id: 7, status: "cancelled", promised_on: "2026-10-23", promised_amount: 5 },
  { id: 8, status: "pending", promised_on: "2026-10-23", promised_amount: 1 },
];
const g = groupPromises(rows, today);
eq("overdue oldest first", g.overdue.map((r) => r.id), [5, 2]);
eq("today larger amount first", g.today.map((r) => r.id), [6, 4]);
eq("upcoming soonest first", g.upcoming.map((r) => r.id), [8, 1]);
eq("kept/cancelled excluded", [...g.overdue, ...g.today, ...g.upcoming].some((r) => r.id === 3 || r.id === 7), false);
eq("sum rounds to paise", sumPromised([{ promised_amount: "0.1" }, { promised_amount: 0.2 }, { promised_amount: 100 }]), 100.3);
eq("sum empty", sumPromised([]), 0);
eq("IST day before 18:30Z", todayKeyIST(new Date("2026-10-22T18:29:59Z")), "2026-10-22");
eq("IST day rolls at 18:30Z", todayKeyIST(new Date("2026-10-22T18:30:00Z")), "2026-10-23");
eq("daysBetween", daysBetween("2026-10-20", "2026-10-22"), 2);
eq("daysBetween across year", daysBetween("2026-12-30", "2027-01-02"), 3);

// customer alerts
const L = { allergies: "Allergic to", conditions: "Conditions" };
eq("alert both", buildCustomerAlertText({ allergies: "Penicillin", conditions: "Diabetes" }, L), "Allergic to: Penicillin | Conditions: Diabetes");
eq("alert allergies only", buildCustomerAlertText({ allergies: " Sulfa  drugs ", conditions: null }, L), "Allergic to: Sulfa drugs");
eq("alert none", buildCustomerAlertText({ allergies: "  ", conditions: "" }, L), "");
eq("alert null customer", buildCustomerAlertText(null, L), "");
eq("hasAlert true", hasCustomerAlert({ conditions: "BP" }), true);
eq("hasAlert false", hasCustomerAlert({ allergies: "", conditions: null }), false);
done();
