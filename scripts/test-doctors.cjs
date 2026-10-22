/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script, not app code */
// Tests src/lib/doctors.ts.   Run: node scripts/test-doctors.cjs
const { load, makeEq } = require("./_ts-load.cjs");
const { eq, done } = makeEq();
const d = load("src/lib/doctors.ts");

eq("Dr prefix + dots", d.normalizeDoctorKey("Dr. A. Sharma"), "a sharma");
eq("case + spacing", d.normalizeDoctorKey("  DR   a sharma "), "a sharma");
eq("empty", d.normalizeDoctorKey("  "), "");
eq("null", d.normalizeDoctorKey(null), "");
eq("only Dr stays", d.normalizeDoctorKey("Dr"), "dr");

const sales = [
  { id: 1, sale_date: "2026-10-01T05:00:00Z", total: "100", doctor_name: "Dr. Sharma", doctor_reg_no: "MMC123" },
  { id: 2, sale_date: "2026-10-05T05:00:00Z", total: 50, doctor_name: "DR SHARMA", doctor_reg_no: null },
  { id: 3, sale_date: "2026-10-03T05:00:00Z", total: 500, doctor_name: "Dr Patil", doctor_reg_no: "MMC9" },
  { id: 4, sale_date: "2026-10-04T05:00:00Z", total: 10, doctor_name: null, doctor_reg_no: null },
  { id: 5, sale_date: "2026-10-06T05:00:00Z", total: 20, doctor_name: "Dr. Sharma", doctor_reg_no: "MMC123" },
];
const items = [
  { sale_id: 1, medicine_name: "Amox", quantity: 10 },
  { sale_id: 2, medicine_name: "Amox", quantity: 5 },
  { sale_id: 2, medicine_name: "Pan", quantity: 20 },
  { sale_id: 5, medicine_name: "Azee", quantity: 3 },
  { sale_id: 5, medicine_name: "Dolo", quantity: 1 },
  { sale_id: 5, medicine_name: "Zinc", quantity: 1 },
  { sale_id: 3, medicine_name: "Insulin", quantity: 2 },
  { sale_id: 4, medicine_name: "Ignored", quantity: 9 },
];
const rows = d.aggregateDoctors(sales, items);
eq("two doctors, anonymous bill ignored", rows.length, 2);
eq("Patil has the most revenue so is first", rows[0].name, "Dr Patil");
const sh = rows[1];
eq("variants merge", sh.bills, 3);
eq("revenue sums", sh.revenue, 170);
eq("most common spelling", sh.name, "Dr. Sharma");
eq("reg no found despite a bill without one", sh.regNo, "MMC123");
eq("last prescribed", sh.lastDate, "2026-10-06T05:00:00Z");
eq("top 3 medicines by units", sh.topMedicines, [{ name: "Pan", units: 20 }, { name: "Amox", units: 15 }, { name: "Azee", units: 3 }]);

const freq = d.frequentDoctors(sales, 5);
eq("frequent: most bills first", freq.map((f) => f.name), ["Dr. Sharma", "Dr Patil"]);
eq("frequent: limit", d.frequentDoctors(sales, 1).length, 1);
eq("frequent: empty", d.frequentDoctors([], 5), []);
done();
