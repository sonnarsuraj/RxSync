/**
 * Downloadable sample .xlsx for the bulk supplier importer. Every header is the primary alias for its field, so
 * uploading this exact file maps every column automatically: it is both the template and a working example.
 */

const HEADERS = ["Name", "Phone", "GSTIN", "Address", "Opening Balance"];

const ROWS: (string | number)[][] = [
  ["Sharma Medical Distributors", "9876543210", "27AABCU9603R1ZM", "12 Pharma Lane, Andheri", 45000],
  ["Mahesh Agencies", "9123456780", "", "Station Road", "12,500"],
  ["Care Pharma", "", "", "", -2000],
  ["New Stockist", "", "", "", ""],
];

const NOTES: string[][] = [
  ["How to fill this sheet"],
  ["Name is the only required column."],
  ["Opening Balance = what you owe this supplier today (payable). A positive number or '45000 Cr' = you owe them."],
  ["A negative number, '(2000)' or '2000 Dr' = the supplier owes you (for example an advance you paid)."],
  ["Leave Opening Balance blank for suppliers you owe nothing."],
  ["GSTIN: 15 characters. Leave blank if you don't have it."],
  ["Suppliers already in RxSync (same name and phone) are not added twice."],
];

export async function downloadSampleSupplierFile(): Promise<void> {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([HEADERS, ...ROWS]);
  sheet["!cols"] = HEADERS.map((h) => ({ wch: Math.max(h.length + 4, 18) }));
  // Phone numbers stay text so Excel never turns them into 9.87654E+09.
  ROWS.forEach((row, i) => {
    const cell = sheet[XLSX.utils.encode_cell({ r: i + 1, c: 1 })];
    if (cell && row[1] !== "") {
      cell.t = "s";
      cell.z = "@";
    }
  });
  const notes = XLSX.utils.aoa_to_sheet(NOTES);
  notes["!cols"] = [{ wch: 110 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Suppliers");
  XLSX.utils.book_append_sheet(workbook, notes, "How to fill");
  XLSX.writeFile(workbook, "rxsync-supplier-import-sample.xlsx");
}
