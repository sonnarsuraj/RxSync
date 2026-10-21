/**
 * Downloadable sample .xlsx for the bulk customer importer. Every header is the primary alias for its field, so
 * uploading this exact file maps every column automatically: it is both the template and a working example.
 * Client-side only, via the same lazily loaded `xlsx` package the importer uses to read uploads.
 */

const HEADERS = ["Name", "Phone", "Address", "Area", "Opening Balance", "Credit Limit"];

const ROWS: (string | number)[][] = [
  ["Ramesh Kumar", "9876543210", "12 MG Road", "Andheri", 1500, 5000],
  ["Sunita Devi", "9123456780", "Shop 4, Market Lane", "Borivali", "2,250", 3000],
  ["Mohan Lal", "9988776655", "", "Dadar", -300, ""],
  ["Geeta Sharma", "", "Near Station", "", "", ""],
];

const NOTES: string[][] = [
  ["How to fill this sheet"],
  ["Name is the only required column."],
  ["Opening Balance = what the customer owes you today (udhaar). Positive number or '1500 Dr' = customer owes you."],
  ["A negative number, '(300)' or '300 Cr' = you hold the customer's advance money (you owe them)."],
  ["Leave Opening Balance blank for customers with no dues."],
  ["Phone: 10-digit mobile number. +91 and spaces are fine. Two customers can share one phone number if their names differ."],
  ["Customers already in RxSync (same name and phone) are not added twice."],
];

export async function downloadSampleCustomerFile(): Promise<void> {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([HEADERS, ...ROWS]);
  sheet["!cols"] = HEADERS.map((h) => ({ wch: Math.max(h.length + 4, 16) }));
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
  XLSX.utils.book_append_sheet(workbook, sheet, "Customers");
  XLSX.utils.book_append_sheet(workbook, notes, "How to fill");
  XLSX.writeFile(workbook, "rxsync-customer-import-sample.xlsx");
}
