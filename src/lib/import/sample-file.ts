/**
 * Generates a downloadable sample .xlsx for the bulk medicine importer.
 * Every header below is the primary alias for its `MEDICINE_IMPORT_FIELDS`
 * entry, so re-uploading this exact file auto-maps every column at full
 * confidence — it's simultaneously a template and a working example, not
 * just documentation. Client-side only, via the same `xlsx` package (lazy-
 * loaded) the importer already uses to parse uploads — no server round trip,
 * no new dependency.
 */

const SAMPLE_HEADERS = [
  "Name",
  "Company",
  "Generic Name",
  "Category",
  "HSN Code",
  "GST %",
  "Selling Price",
  "MRP",
  "Unit",
  "Barcode",
  "Reorder Level",
  "Prescription Required",
  "Pack Size",
  "Opening Stock",
  "Purchase Cost",
  "Batch No",
  "Expiry Date",
];

// Selling Price is deliberately below MRP on every row — real pharmacy data
// almost never has them equal, and this is also a live example of the
// MRP-vs-sellingPrice distinction the importer now supports. Dates are
// DD/MM/YYYY (day-first), matching normalizeDateValue's expected format.
const SAMPLE_ROWS: (string | number)[][] = [
  ["Paracetamol 500mg Tablets", "Cipla", "Paracetamol", "Tablets", "30049099", 5, 25, 28, "Strip", "8901234567890", 20, "No", 10, 100, 18, "B2024001", "31/12/2027"],
  ["Amoxicillin 250mg Capsules", "Sun Pharma", "Amoxicillin", "Capsules", "30041000", 12, 45, 48, "Strip", "8901234567891", 15, "Yes", 10, 50, 32, "B2024002", "30/06/2026"],
  ["Cough Syrup 100ml", "Dr. Reddy's", "Dextromethorphan", "Syrup", "30049099", 12, 85, 90, "Bottle", "8901234567892", 10, "No", 1, 30, 60, "B2024003", "15/03/2027"],
];

export async function downloadSampleMedicineFile(): Promise<void> {
  const XLSX = await import("xlsx");
  const worksheet = XLSX.utils.aoa_to_sheet([SAMPLE_HEADERS, ...SAMPLE_ROWS]);
  worksheet["!cols"] = SAMPLE_HEADERS.map((header) => ({ wch: Math.max(header.length + 2, 12) }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Medicines");
  XLSX.writeFile(workbook, "rxsync-medicine-import-sample.xlsx");
}
