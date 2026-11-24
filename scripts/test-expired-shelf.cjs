/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/expired-shelf.ts (the dashboard's "expired stock still on the shelf" alert).   Run: node scripts/test-expired-shelf.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const x = load("src/lib/expired-shelf.ts");

const row = (batch_id, days, qty, name = `Med ${batch_id}`, batch_no = `B${batch_id}`) => ({ batch_id, medicine_name: name, batch_no, quantity_on_hand: qty, days_to_expiry: days });

// ---- nothing expired
eq("no rows → no alert", x.summarizeExpiredShelf([], null), { batches: 0, units: 0, value: null, items: [] });
eq("a batch expiring today (0 days) is not expired", x.summarizeExpiredShelf([row(1, 0, 5)], new Map([[1, 10]])).batches, 0);
eq("an empty expired batch is ignored", x.summarizeExpiredShelf([row(1, -3, 0)], null).batches, 0);

// ---- counts, units, preview order
const rows = [row(1, -2, 10, "Dolo 650"), row(2, -40, 3, "Augmentin"), row(3, -7, 5, "Pan 40"), row(4, -1, 2, "ORS"), row(5, 12, 50, "Future")];
const s = x.summarizeExpiredShelf(rows, null);
eq("counts only expired in-stock batches", s.batches, 4);
eq("units add up", s.units, 20);
eq("preview is the 3 most overdue, most overdue first", s.items.map((i) => [i.name, i.daysAgo]), [["Augmentin", 40], ["Pan 40", 7], ["Dolo 650", 2]]);
eq("no cost lookup → no value", s.value, null);

// ---- value at cost
const cost = new Map([[1, 20], [2, 100], [3, 8.5], [4, 4]]);
eq("value = qty × cost over expired batches only", x.summarizeExpiredShelf(rows, cost).value, 10 * 20 + 3 * 100 + 5 * 8.5 + 2 * 4);
const partial = new Map([[1, 20], [2, 100], [3, 8.5]]);
eq("one batch without a recorded cost → no value (never a partial total)", x.summarizeExpiredShelf(rows, partial).value, null);
eq("cost of a non-expired batch is not needed", x.summarizeExpiredShelf([row(1, -1, 2), row(5, 9, 100)], new Map([[1, 5]])).value, 10);

// ---- tie-break is stable
const ties = x.summarizeExpiredShelf([row(9, -5, 1), row(3, -5, 1), row(7, -5, 1)], null);
eq("equal days: lower batch id first (stable across refreshes)", ties.items.map((i) => i.batchId), [3, 7, 9]);
eq("numeric strings from the API are handled", x.summarizeExpiredShelf([row(1, "-3", "4")], new Map([[1, 2.5]])), { batches: 1, units: 4, value: 10, items: [{ batchId: 1, name: "Med 1", batchNo: "B1", daysAgo: 3 }] });

done();
