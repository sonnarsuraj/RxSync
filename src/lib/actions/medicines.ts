"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { medicineSchema, firstZodErrorCode, type MedicineInput } from "@/lib/validators";
import { normalizeText } from "@/lib/import/medicine-import-fields";

/**
 * Both `medicines_store_barcode_key` and `medicines_store_name_key` raise the
 * same Postgres code (23505) — the constraint name in the message is the only
 * way to tell which one fired, so the UI can say the right thing.
 */
function uniqueViolationField(error: { code?: string; message?: string } | null): "barcode" | "name" | null {
  if (!error || error.code !== "23505") return null;
  if (error.message?.includes("medicines_store_barcode_key")) return "barcode";
  if (error.message?.includes("medicines_store_name_key")) return "name";
  return null;
}

function toMedicineRow(d: MedicineInput) {
  return {
    name: d.name,
    generic_name: d.genericName || null,
    company: d.company || null,
    category: d.category || null,
    hsn_code: d.hsnCode || null,
    gst_percent: d.gstPercent,
    pack_size: d.packSize,
    unit_label: d.unitLabel,
    secondary_pack_size: d.secondaryPackSize || null,
    secondary_unit_label: d.secondaryUnitLabel || null,
    selling_price: d.sellingPrice,
    barcode: d.barcode || null,
    reorder_level: d.reorderLevel,
    prescription_required: d.prescriptionRequired,
  };
}

export type MedicineFormState = {
  error?: string;
  success?: boolean | { id: number; name: string; unit_label: string; gst_percent: number };
  fields?: any;
};

function parseMedicineForm(formData: FormData) {
  return medicineSchema.safeParse({
    name: formData.get("name"),
    genericName: formData.get("genericName") || undefined,
    company: formData.get("company") || undefined,
    category: formData.get("category") || undefined,
    hsnCode: formData.get("hsnCode") || undefined,
    gstPercent: formData.get("gstPercent") || 0,
    packSize: formData.get("packSize") || 1,
    unitLabel: formData.get("unitLabel") || "unit",
    secondaryPackSize: formData.get("secondaryPackSize") || undefined,
    secondaryUnitLabel: formData.get("secondaryUnitLabel") || undefined,
    sellingPrice: formData.get("sellingPrice") || 0,
    barcode: formData.get("barcode") || undefined,
    reorderLevel: formData.get("reorderLevel") || 0,
    prescriptionRequired: formData.get("prescriptionRequired") === "on",
  });
}

export async function createMedicine(
  _prevState: MedicineFormState,
  formData: FormData,
): Promise<MedicineFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseMedicineForm(formData);
  if (!parsed.success) return { error: "invalidInput", fields };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("medicines")
    .insert(toMedicineRow(d))
    .select("id, name, unit_label, gst_percent")
    .single();

  if (error || !data) {
    const violation = uniqueViolationField(error);
    return {
      error: violation === "barcode" ? "duplicateBarcode" : violation === "name" ? "duplicateName" : "saveFailed",
      fields,
    };
  }

  revalidatePath("/dashboard/inventory");
  return { success: data };
}

export async function updateMedicine(
  medicineId: number,
  _prevState: MedicineFormState,
  formData: FormData,
): Promise<MedicineFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseMedicineForm(formData);
  if (!parsed.success) return { error: "invalidInput", fields };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("medicines")
    .update(toMedicineRow(d))
    .eq("id", medicineId);

  if (error) {
    const violation = uniqueViolationField(error);
    return {
      error: violation === "barcode" ? "duplicateBarcode" : violation === "name" ? "duplicateName" : "saveFailed",
      fields,
    };
  }

  revalidatePath("/dashboard/inventory");
  return { success: true };
}

export async function deactivateMedicine(medicineId: number) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("medicines")
    .update({ is_active: false })
    .eq("id", medicineId);
  revalidatePath("/dashboard/inventory");
  return { error: error ? "deleteFailed" : undefined };
}

export type BulkImportRow = {
  /** 1-based row number in the uploaded file, for user-facing reference only. */
  rowNumber: number;
  input: Record<string, unknown>;
};

export type BulkImportResult = {
  imported: number;
  skippedDuplicates: { rowNumber: number; name: string }[];
  skippedInvalid: { rowNumber: number; reason: string }[];
};

/**
 * Re-validates and re-checks duplicates server-side — the client already did
 * both for the preview screen, but that's UX only, never trusted for the write.
 */
export async function bulkImportMedicines(rows: BulkImportRow[]): Promise<BulkImportResult> {
  const supabase = await createClient();

  const skippedInvalid: { rowNumber: number; reason: string }[] = [];
  const skippedDuplicates: { rowNumber: number; name: string }[] = [];
  const candidates: { rowNumber: number; data: MedicineInput }[] = [];

  for (const row of rows) {
    const parsed = medicineSchema.safeParse(row.input);
    if (!parsed.success) {
      skippedInvalid.push({ rowNumber: row.rowNumber, reason: firstZodErrorCode(parsed.error) });
      continue;
    }
    candidates.push({ rowNumber: row.rowNumber, data: parsed.data });
  }

  if (candidates.length === 0) {
    return { imported: 0, skippedDuplicates, skippedInvalid };
  }

  const { data: existing } = await supabase
    .from("medicines")
    .select("name, barcode")
    .eq("is_active", true);
  const existingNames = new Set((existing ?? []).map((m) => normalizeText(m.name)));
  const existingBarcodes = new Set(
    (existing ?? []).map((m) => m.barcode).filter((b): b is string => !!b),
  );

  const toInsert: typeof candidates = [];
  const seenNamesInBatch = new Set<string>();
  const seenBarcodesInBatch = new Set<string>();

  for (const candidate of candidates) {
    const nameKey = normalizeText(candidate.data.name);
    if (existingNames.has(nameKey) || seenNamesInBatch.has(nameKey)) {
      skippedDuplicates.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
      continue;
    }
    seenNamesInBatch.add(nameKey);

    // A colliding barcode would fail the whole batch insert on the unique
    // constraint — drop just the barcode rather than reject an otherwise-good row.
    const barcode = candidate.data.barcode?.trim() || null;
    if (barcode && (existingBarcodes.has(barcode) || seenBarcodesInBatch.has(barcode))) {
      candidate.data.barcode = undefined;
    } else if (barcode) {
      seenBarcodesInBatch.add(barcode);
    }

    toInsert.push(candidate);
  }

  if (toInsert.length === 0) {
    return { imported: 0, skippedDuplicates, skippedInvalid };
  }

  const { data: inserted, error } = await supabase
    .from("medicines")
    .insert(toInsert.map(({ data: d }) => toMedicineRow(d)))
    .select("id");

  if (!error) {
    revalidatePath("/dashboard/inventory");
    return { imported: inserted?.length ?? toInsert.length, skippedDuplicates, skippedInvalid };
  }

  // The pre-checks above close the known collision cases (existing/in-batch
  // name and barcode), but a genuine race — another insert landing on the
  // same name between this function's duplicate check and its own insert —
  // is still possible now that `medicines_store_name_key` exists. Rather than
  // fail every row in what could be a multi-thousand-row batch over one
  // unlucky collision, fall back to inserting one row at a time so only the
  // actual offending row(s) get reported.
  let importedCount = 0;
  for (const candidate of toInsert) {
    const { error: rowError } = await supabase.from("medicines").insert(toMedicineRow(candidate.data));
    if (!rowError) {
      importedCount += 1;
      continue;
    }
    if (uniqueViolationField(rowError)) {
      skippedDuplicates.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
    } else {
      skippedInvalid.push({ rowNumber: candidate.rowNumber, reason: "importFailed" });
    }
  }

  if (importedCount > 0) revalidatePath("/dashboard/inventory");
  return { imported: importedCount, skippedDuplicates, skippedInvalid };
}
