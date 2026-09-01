import { medicineSchema } from "../src/lib/validators.ts";
const r = medicineSchema.safeParse({ name: "Test Med", gstPercent: 12, packSize: 10, unitLabel: "strip", sellingPrice: 50, reorderLevel: 0, prescriptionRequired: false });
console.log("GST=12% accepted by bulk-import schema?", r.success);
const r2 = medicineSchema.safeParse({ name: "Test Med 2", gstPercent: 28, packSize: 10, unitLabel: "strip", sellingPrice: 50, reorderLevel: 0, prescriptionRequired: false });
console.log("GST=28% accepted?", r2.success);
