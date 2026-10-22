/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Pure-logic test of src/lib/health-score.ts.  Run: node scripts/test-health-score.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const h = load("src/lib/health-score.ts");
const { eq, done } = makeEq();

const base = {
  activeMedicines: 100, lowStockMedicines: 0, stockValue: 100000, expiringValue60: 0,
  udhaarBalance: 0, sales30: 100000, salesPrev30: 100000, licences: { valid: 3, expiring: 0, expired: 0 },
};
const part = (r, k) => r.parts.find((p) => p.key === k);

eq("weights sum to 100", Object.values(h.HEALTH_WEIGHTS).reduce((a, b) => a + b, 0), 100);
eq("grades", [95, 85, 84, 70, 69, 55, 40, 39, 0].map(h.gradeFor), ["A", "A", "B", "B", "C", "C", "D", "E", "E"]);

const healthy = h.computeHealth(base);
eq("healthy store: all five parts", healthy.parts.map((p) => p.key), ["availability", "expiry", "udhaar", "trend", "compliance"]);
// trend flat = 70, the rest 100 -> (30*100+25*100+20*100+15*70+10*100)/100 = 95.5 -> 96
eq("healthy store score", healthy.score, 96);
eq("healthy grade", healthy.grade, "A");

eq("availability: 10% low = 80", part(h.computeHealth({ ...base, lowStockMedicines: 10 }), "availability").score, 80);
eq("availability: half low = 0", part(h.computeHealth({ ...base, lowStockMedicines: 50 }), "availability").score, 0);
eq("availability hint key when low", part(h.computeHealth({ ...base, lowStockMedicines: 10 }), "availability").hintKey, "availabilityLow");
eq("expiry: 10% exposed = 60", part(h.computeHealth({ ...base, expiringValue60: 10000 }), "expiry").score, 60);
eq("expiry: 25% exposed = 0", part(h.computeHealth({ ...base, expiringValue60: 25000 }), "expiry").score, 0);
eq("expiry omitted with no stock value", part(h.computeHealth({ ...base, stockValue: 0 }), "expiry"), undefined);

eq("udhaar with ageing: 30% old = 70", part(h.computeHealth({ ...base, udhaarBalance: 10000, udhaarOlder60: 3000 }), "udhaar").score, 70);
eq("udhaar fallback: balance = 75% of sales30 -> 50", part(h.computeHealth({ ...base, udhaarBalance: 75000 }), "udhaar").score, 50);
eq("udhaar fallback: balance but no sales = 0", part(h.computeHealth({ ...base, udhaarBalance: 5000, sales30: 0, salesPrev30: 0 }), "udhaar").score, 0);
eq("udhaar none = 100", part(healthy, "udhaar").score, 100);

eq("trend +20% = 90", part(h.computeHealth({ ...base, sales30: 120000 }), "trend").score, 90);
eq("trend -50% = 20", part(h.computeHealth({ ...base, sales30: 50000 }), "trend").score, 20);
eq("trend capped at 100", part(h.computeHealth({ ...base, sales30: 500000 }), "trend").score, 100);
eq("trend floored at 0", part(h.computeHealth({ ...base, sales30: 1 }), "trend").score, 0);
eq("trend: new store (no previous) = 80", part(h.computeHealth({ ...base, salesPrev30: 0 }), "trend").score, 80);
eq("trend omitted with no sales at all", part(h.computeHealth({ ...base, sales30: 0, salesPrev30: 0 }), "trend"), undefined);

eq("compliance: expired one of three = 67", part(h.computeHealth({ ...base, licences: { valid: 2, expiring: 0, expired: 1 } }), "compliance").score, 67);
eq("compliance: expiring counts half", part(h.computeHealth({ ...base, licences: { valid: 1, expiring: 1, expired: 0 } }), "compliance").score, 75);
const noLic = h.computeHealth({ ...base, licences: null });
eq("compliance omitted when table missing", part(noLic, "compliance"), undefined);
// rest re-scaled: (30*100+25*100+20*100+15*70)/90 = 95 -> 96? compute: 3000+2500+2000+1050=8550/90=95
eq("score re-scales without compliance", noLic.score, 95);
eq("empty licence list omitted", part(h.computeHealth({ ...base, licences: { valid: 0, expiring: 0, expired: 0 } }), "compliance"), undefined);

const nothing = h.computeHealth({ activeMedicines: 0, lowStockMedicines: 0, stockValue: 0, expiringValue60: 0, udhaarBalance: 0, sales30: 0, salesPrev30: 0, licences: null });
eq("no data at all: only udhaar (none) -> 100", [nothing.parts.length, nothing.score], [1, 100]);

const bad = h.computeHealth({ ...base, lowStockMedicines: 60, expiringValue60: 30000, udhaarBalance: 200000, sales30: 40000, salesPrev30: 100000, licences: { valid: 0, expiring: 0, expired: 2 } });
eq("bad store grade E", bad.grade, "E");
eq("weakest 3 sorted ascending", h.weakestParts(bad, 3).map((p) => p.score), [0, 0, 0]);
const mixed = h.computeHealth({ ...base, lowStockMedicines: 10, expiringValue60: 10000 });
eq("weakest picks lowest first", h.weakestParts(mixed, 2).map((p) => p.key), ["expiry", "trend"]);
eq("every part has hint + key", mixed.parts.every((p) => p.hint.length > 0 && p.hintKey.length > 0), true);
done();
