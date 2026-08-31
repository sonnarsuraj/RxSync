import { searchMasterCatalog } from "../src/lib/actions/medicines.ts";

async function runTest() {
  console.log("=== Testing searchMasterCatalog with RxNav Fallback ===");

  console.log("\nSearching for 'metfor'...");
  const start = Date.now();
  const results = await searchMasterCatalog("metfor");
  const elapsed = Date.now() - start;

  console.log(`Returned ${results.length} suggestions in ${elapsed}ms:`);
  results.slice(0, 8).forEach((item, i) => {
    console.log(`${i + 1}. ${item.name} | Brand: ${item.company} | GST: ${item.gstPercent}% | HSN: ${item.hsnCode}`);
  });
}

runTest().catch((err) => console.error("Test error:", err));
