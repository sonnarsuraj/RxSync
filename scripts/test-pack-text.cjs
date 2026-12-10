/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/pack-text.ts: the bill's Pkg column -> per strip or per piece, never a 10x billing blunder.
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const p = load("src/lib/pack-text.ts");

const kind = (t, name = "") => {
  const r = p.parsePackText(t, name);
  return r ? [r.kind, r.size ?? r.ml ?? r.grams ?? null] : null;
};

// ---- reading the Pkg column (real values from Sadhana / Kirti bills + common Indian formats)
eq("Sadhana Pkg column", ["60ML", "3+1*", "200M", "10PC", "180M", "1"].map((t) => kind(t)), [
  ["liquid", 60], ["offer", null], ["liquid", 200], ["packet", 10], ["liquid", 180], ["single", null],
]);
eq("strips", ["10S", "10'S", "10 TAB", "15CAP", "1X10", "1*15", "10T"].map((t) => kind(t)), [
  ["strip", 10], ["strip", 10], ["strip", 10], ["strip", 15], ["strip", 10], ["strip", 15], ["strip", 10],
]);
eq("box of strips keeps the strip size", [p.parsePackText("10X10").size, p.parsePackText("10X10").boxOf], [10, 10]);
eq("capsule vs tablet", [p.parsePackText("15CAP").piece, p.parsePackText("10S", "AZITHRAL 500 CAP").piece, p.parsePackText("10S", "DOLO 650").piece], ["capsule", "capsule", "tablet"]);
eq("Kirti: bare 10 + 'Cap' name = strip of 10 capsules", kind("10", "H. Narasimha G. Cap"), ["strip", 10]);
eq("bare 10 without a tablet/capsule name = unknown (no guess)", kind("10", "VEET WAX STRIPS"), ["unknown", null]);
eq("weights / volumes", [kind("15GM"), kind("1KG"), kind("1L"), kind("100 ML")], [["weight", 15], ["weight", 1000], ["liquid", 1000], ["liquid", 100]]);
eq("offers are never a pack size", [kind("10+1"), kind("2+1FREE")], [["offer", null], ["offer", null]]);
eq("empty -> null", p.parsePackText(""), null);

// ---- new medicines are created to match the line (stock / cost / MRP always agree)
const nm = (pack, name, rate = 50, mrp = 60) => {
  const d = p.decidePackLine({ packText: pack, productName: name, rate, mrp, medicine: null });
  return [d.mode, d.size, d.newMedicine.unitLabel, d.newMedicine.secondaryPackSize, d.newMedicine.secondaryUnitLabel];
};
eq("new: DOLO 650 10S -> tablets, strip of 10, converted", nm("10S", "DOLO 650"), ["convert", 10, "tablet", 10, "strip"]);
eq("new: Kirti capsules pack 10 -> capsules, strip of 10", nm("10", "H. Narasimha G. Cap"), ["convert", 10, "capsule", 10, "strip"]);
eq("new: Dettol 60ML -> bottle, as billed", nm("60ML", "DETTOL LIQUID 60ML"), ["asBilled", 1, "bottle", null, null]);
eq("new: Kohinoor 10PC -> pack, as billed (sold whole)", nm("10PC", "KOHINOOR XTRATIME 10PCS"), ["asBilled", 1, "pack", null, null]);
eq("new: cream 15GM -> tube", nm("15GM", "BETNOVATE CREAM"), ["asBilled", 1, "tube", null, null]);
eq("new: offer in Pkg -> not split", nm("3+1*", "DETTOL SOAP3+1*75 GN (SC)"), ["asBilled", 1, "unit", null, null]);
eq("new: tablet name but no strip size -> counted per strip, never split on a guess", nm("", "PAN 40 TAB"), ["asBilled", 1, "strip", null, null]);

// ---- known medicines: price history decides; contradictions -> ask
const dolo = { unit_label: "tablet", secondary_pack_size: 10, secondary_unit_label: "strip", avgPurchaseCost: 2.1, selling_price: 3.2 };
const dec = (pack, rate, mrp, med = dolo, name = "DOLO 650") => {
  const d = p.decidePackLine({ packText: pack, productName: name, rate, mrp, medicine: med });
  return [d.mode, d.why];
};
eq("strip price on a tablet medicine -> convert (price history)", dec("10S", 21, 32), ["convert", "priceHistory"]);
eq("per-tablet price, no Pkg -> as billed (price history)", dec("", 2.05, 3.2), ["asBilled", "priceHistory"]);
eq("per-tablet price but Pkg says 10S -> ask", dec("10S", 2.05, 3.2), ["ask", "priceConflict"]);
eq("bill 15S but medicine is strip of 10 -> ask", dec("15S", 31.5, 48), ["ask", "billPackMismatch"]);
eq("rate says strip, MRP says tablet -> ask", dec("", 21, 3.2), ["ask", "priceConflict"]);
eq("price far from both -> ask", dec("", 9, 14), ["ask", "priceConflict"]);
const fresh = { unit_label: "tablet", secondary_pack_size: 10, secondary_unit_label: "strip" };
eq("no history + bill 10S -> convert (bill pack)", dec("10S", 21, 32, fresh), ["convert", "billPack"]);
eq("no history + no pack -> ask (never guess)", dec("", 21, 32, fresh), ["ask", "noEvidence"]);
eq("tablet medicine without strip size on file, bill 10S -> uses bill's 10", (() => {
  const d = p.decidePackLine({ packText: "10S", productName: "PAN 40", rate: 45, mrp: 60, medicine: { unit_label: "tablet" } });
  return [d.mode, d.size];
})(), ["convert", 10]);
eq("bottle medicine: nothing to split", dec("100ML", 80, 110, { unit_label: "bottle", avgPurchaseCost: 80 }), ["asBilled", "notSplit"]);
eq("old 'unit' medicine + 10S: kept as billed (matches how it is stocked)", dec("10S", 21, 32, { unit_label: "unit", avgPurchaseCost: 21 }), ["asBilled", "notSplit"]);
// ---- through the real bill analysis the scan screen uses (+ the conversion it applies)
const scan = load("src/lib/purchase-bill-scan.ts");
const bill = {
  supplier: { name: "X", gstin: null, phone: null, address: null, drugLicenseNo: null },
  billedTo: { name: null, gstin: null },
  invoice: { invoiceNumber: "1", invoiceDate: null, paymentMode: "cash", isGstInclusive: true, grossAmount: null, taxAmount: null, netAmount: null },
  items: [
    { rawName: "DOLO 650", packText: "10S", quantity: 5, freeQuantity: 1, rate: 21, mrp: 32, discountPercent: 0, gstPercent: 12, lineAmount: 105 },
    { rawName: "DETTOL LIQUID 60ML", packText: "60ML", quantity: 6, freeQuantity: 0, rate: 38.12, mrp: 45.63, discountPercent: 0, gstPercent: 5, lineAmount: 228.72 },
  ],
};
const a = scan.analyzeExtractedBill({ bill, suppliers: [], medicines: [{ id: 1, name: "DOLO 650", gst_percent: 12, ...dolo }] });
eq("analysis: Dolo strip bill -> convert by 10; Dettol new bottle as billed", a.items.map((i) => [i.pack.mode, i.pack.size]), [["convert", 10], ["asBilled", 1]]);
const c = scan.convertPackLineToUnits(a.items[0], a.items[0].pack.size);
eq("conversion moves qty, free, cost and MRP together (one price per tablet)", [c.quantity, c.freeQuantity, c.unitCost, c.mrp], [50, 10, 2.1, 3.2]);
done();
