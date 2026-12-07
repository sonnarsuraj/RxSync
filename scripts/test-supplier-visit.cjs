/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/supplier-visit.ts (payable overdue, expiring/returnable batches, 60-day dead stock, WhatsApp order text).
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const sv = load("src/lib/supplier-visit.ts");

// ---- Payable & overdue
const pay = sv.summarizeSupplierPayable({
  payableBalance: 4500,
  creditDays: 15,
  todayYmd: "2026-12-07",
  purchases: [
    { id: 1, purchaseDate: "2026-11-10", total: 2000, amountPaid: 0 },
    { id: 2, purchaseDate: "2026-12-01", total: 2500, amountPaid: 0 },
    { id: 3, purchaseDate: "2026-10-01", total: 1000, amountPaid: 1000 },
  ],
});
eq("unpaid count excludes paid bill", pay.unpaidCount, 2);
eq("oldest unpaid date is 2026-11-10", pay.oldestUnpaidDate, "2026-11-10");
eq("overdueDays = 27 - 15 = 12", [pay.isOverdue, pay.overdueDays], [true, 12]);

// ---- Expiring / expired batches for this supplier
const batches = [
  { batchId: 1, medicineId: 10, medicineName: "Med A", batchNo: "B1", expiryDate: "2026-11-30", quantityOnHand: 5, purchasePrice: 20, lastSupplierId: 7 },
  { batchId: 2, medicineId: 20, medicineName: "Med B", batchNo: "B2", expiryDate: "2027-01-15", quantityOnHand: 10, purchasePrice: 15, lastSupplierId: 7 },
  { batchId: 3, medicineId: 30, medicineName: "Med C", batchNo: "B3", expiryDate: "2028-05-01", quantityOnHand: 8, purchasePrice: 10, lastSupplierId: 7 },
  { batchId: 4, medicineId: 40, medicineName: "Med D", batchNo: "B4", expiryDate: "2026-12-15", quantityOnHand: 3, purchasePrice: 50, lastSupplierId: 99 },
];
const exp = sv.pickSupplierExpiringBatches({ supplierId: 7, todayYmd: "2026-12-07", batches, horizonDays: 90 });
eq("picks 2 expiring/expired batches for supplier 7", exp.items.map((i) => i.batchId), [1, 2]);
eq("totalQty = 15, totalCostValue = 5*20 + 10*15 = 250", [exp.totalQty, exp.totalCostValue], [15, 250]);

// ---- Not selling (60+ days)
const dead = sv.pickSupplierNotSelling({
  supplierId: 7,
  batches,
  soldLast60DaysMedicineIds: new Set([10]),
  unitByMedicine: new Map([[10, "strip"], [20, "strip"], [30, "bottle"]]),
});
eq("excludes Med A (sold recently) and Med D (other supplier)", dead.items.map((i) => i.medicineId), [20, 30]);
eq("dead stock totals", [dead.totalQty, dead.totalCostValue], [18, 230]);

// ---- WhatsApp order text
const wa = sv.buildSupplierOrderWhatsAppText({
  storeName: "Samruddhi Medical",
  supplierName: "Sadhana Agencies",
  items: [{ name: "Dettol 60ml", qty: 12, unitLabel: "bottle" }],
});
eq("WhatsApp order text includes store and item", wa.includes("Samruddhi Medical") && wa.includes("1. Dettol 60ml — 12 bottle"), true);

done();
