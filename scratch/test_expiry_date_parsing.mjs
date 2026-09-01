import { normalizeDateValue } from "../src/lib/import/medicine-import-fields.ts";

// Exact values from the user's real spreadsheet screenshot
const realValues = ["12/27", "01/28", "06/29", "12/28", "05/29", "05/29", "02/29",
  "03/29", "12/28", "06/28", "12/28", "12/28", "03/29", "06/28", "03/29",
  "03/28", "02/28", "10/28", "04/29", "08/27", "06/28", "07/28", "04/28", "08/28", "06/28"];

console.log("--- real spreadsheet values ---");
for (const v of realValues) {
  console.log(v, "->", normalizeDateValue(v));
}

console.log("\n--- edge cases ---");
const edgeCases = [
  "02/29",       // 2029 is not a leap year -> should be 2029-02-28
  "31/12/2027",  // full DD/MM/YYYY, unambiguous
  "31-Dec-27",   // text month
  "Dec 2027",    // text month, no day
  "31/12",       // ambiguous, no real year - known edge case
  "1/28",        // single-digit month
  "13/28",       // invalid as MM/YY (13 not a month) but could misread as DD/MM with missing year
  "",            // empty
  "not a date",  // garbage
];
for (const v of edgeCases) {
  console.log(JSON.stringify(v), "->", normalizeDateValue(v));
}
