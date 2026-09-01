import { buildRowInput } from "../src/lib/import/medicine-import-fields.ts";

const mappings = {
  name: { mode: "column", header: "Product Name" },
  packSize: { mode: "column", header: "Packing" },
  openingStock: { mode: "column", header: "Qty" },
};

console.log("--- Packing column values ---");
for (const packing of ["10x10", "450 ml", "150 gm", "1 jar", "100 tab", "50 tab", "10 ml", "200 ml"]) {
  const row = buildRowInput({ "Product Name": "Test", "Packing": packing, "Qty": "" }, mappings);
  console.log(JSON.stringify(packing), "-> packSize:", row.packSize, typeof row.packSize);
}

console.log("\n--- Qty column values ---");
for (const qty of ["1 jar", "3 Box", "25 bottle", "23 bottle", "10 bottle", "4 Jar"]) {
  const row = buildRowInput({ "Product Name": "Test", "Packing": "", "Qty": qty }, mappings);
  console.log(JSON.stringify(qty), "-> openingStock:", row.openingStock, typeof row.openingStock);
}
