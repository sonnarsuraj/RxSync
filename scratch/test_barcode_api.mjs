import { lookupBarcode } from "../src/lib/barcode-lookup.ts";

// Test real Indian & global consumer healthcare/wellness barcodes:
const testBarcodes = [
  { label: "Nutella (Global EAN-13)", code: "3017200000093" },
  { label: "Nivea Cream (Personal Care)", code: "4005808700073" },
  { label: "Colgate / Indian FMCG Barcode", code: "8901030922848" },
  { label: "Indian Pharma DataMatrix Test", code: "(01)08901234567890(10)BATCH99(17)281231" },
];

async function runTests() {
  console.log("=== Testing Barcode API Integration ===");

  for (const item of testBarcodes) {
    console.log(`\nTesting ${item.label} [${item.code}]...`);
    const start = Date.now();
    const res = await lookupBarcode(item.code);
    const elapsed = Date.now() - start;

    if (res.found) {
      console.log(`✓ SUCCESS (${elapsed}ms) [Source: ${res.source}]`);
      if (res.name) console.log(`  Name:     ${res.name}`);
      if (res.company) console.log(`  Company:  ${res.company}`);
      if (res.category) console.log(`  Category: ${res.category}`);
      if (res.gtin) console.log(`  GTIN:     ${res.gtin}`);
      if (res.batchNo) console.log(`  Batch:    ${res.batchNo}`);
      if (res.expiryDate) console.log(`  Expiry:   ${res.expiryDate}`);
    } else {
      console.log(`✕ Not found in database (${elapsed}ms)`);
    }
  }

  console.log("\n=== Test Complete ===");
}

runTests().catch((err) => {
  console.error("Test error:", err);
});
