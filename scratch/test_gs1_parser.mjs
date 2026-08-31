import { parseGS1DataMatrix, lookupBarcode } from "../src/lib/barcode-lookup.ts";

console.log("--- realistic raw scan (no parens) ---");
console.log(parseGS1DataMatrix("0108901234567890" + "17281231" + "10BATCH99"));

console.log("--- parenthesized human-readable form ---");
console.log(parseGS1DataMatrix("(01)08901234567890(10)BATCH99(17)281231"));

console.log("--- plain 14-digit non-GS1 barcode (should be empty) ---");
console.log(parseGS1DataMatrix("12345678901234"));

console.log("--- plain EAN-13 (should be empty) ---");
console.log(parseGS1DataMatrix("8901030922848"));

console.log("--- live lookup: mismatched-brand barcode ---");
const r = await lookupBarcode("8901030922848");
console.log(r);
