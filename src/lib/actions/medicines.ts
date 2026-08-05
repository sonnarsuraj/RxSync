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
  stockAdded: number;
  stockFailed: { rowNumber: number; name: string }[];
  skippedDuplicates: { rowNumber: number; name: string }[];
  skippedInvalid: { rowNumber: number; reason: string }[];
};

type StockInfo = { quantity: number; cost: number; mrp: number; batchNo: string; expiryDate: string };

/**
 * Only a positive quantity is importable stock — 0/blank/negative (a data-quality
 * artifact common in legacy exports) means "no opening batch for this row."
 * `batchNo`/`expiryDate` are optional per-row overrides (mapped from the file);
 * blank/unmapped falls back to the shared values for this import run. `mrp` is
 * likewise a per-row override — unmapped/blank falls back to the medicine's own
 * `sellingPrice` (the pre-existing behavior, from before `mrp` was a separate
 * mappable field), not the shared import-run fallback.
 */
function extractStockInfo(
  input: Record<string, unknown>,
  fallbackBatchNo: string,
  fallbackExpiryDate: string,
  fallbackMrp: number,
): StockInfo | null {
  const rawQty = input.openingStock;
  if (rawQty === undefined || rawQty === null || rawQty === "") return null;
  const qty = Number(rawQty);
  if (!Number.isFinite(qty) || qty <= 0) return null;

  const rawCost = input.openingStockCost;
  const cost = rawCost === undefined || rawCost === null || rawCost === "" ? 0 : Number(rawCost);

  const rawMrp = input.mrp;
  const mrp = rawMrp === undefined || rawMrp === null || rawMrp === "" ? NaN : Number(rawMrp);

  return {
    quantity: Math.round(qty),
    cost: Number.isFinite(cost) && cost >= 0 ? cost : 0,
    mrp: Number.isFinite(mrp) && mrp > 0 ? mrp : fallbackMrp,
    batchNo: typeof input.batchNo === "string" ? input.batchNo : fallbackBatchNo,
    expiryDate: typeof input.expiryDate === "string" ? input.expiryDate : fallbackExpiryDate,
  };
}

/**
 * Re-validates and re-checks duplicates server-side — the client already did
 * both for the preview screen, but that's UX only, never trusted for the write.
 * `openingStockExpiry` (the fallback date for any row without its own mapped
 * expiry) is optional — omitted, stock import is skipped entirely regardless
 * of what individual rows contain, since a batch can't be created without one.
 */
export async function bulkImportMedicines(
  rows: BulkImportRow[],
  openingStockExpiry?: string,
): Promise<BulkImportResult> {
  const supabase = await createClient();

  // One shared batch number per import run (used whenever a row doesn't map
  // its own) — every opening-stock batch this call creates without a mapped
  // batch number is still identifiable/filterable together later.
  const fallbackBatchNo = `IMPORT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;

  const skippedInvalid: { rowNumber: number; reason: string }[] = [];
  const skippedDuplicates: { rowNumber: number; name: string }[] = [];
  const stockFailed: { rowNumber: number; name: string }[] = [];
  let stockAdded = 0;
  const candidates: { rowNumber: number; data: MedicineInput; stock: StockInfo | null }[] = [];

  for (const row of rows) {
    const parsed = medicineSchema.safeParse(row.input);
    if (!parsed.success) {
      skippedInvalid.push({ rowNumber: row.rowNumber, reason: firstZodErrorCode(parsed.error) });
      continue;
    }
    candidates.push({
      rowNumber: row.rowNumber,
      data: parsed.data,
      stock: openingStockExpiry
        ? extractStockInfo(row.input, fallbackBatchNo, openingStockExpiry, parsed.data.sellingPrice)
        : null,
    });
  }

  if (candidates.length === 0) {
    return { imported: 0, stockAdded, stockFailed, skippedDuplicates, skippedInvalid };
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
    return { imported: 0, stockAdded, stockFailed, skippedDuplicates, skippedInvalid };
  }

  const needsStoreId = toInsert.some((c) => c.stock !== null);
  let storeId: number | null = null;
  if (needsStoreId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: profile } = user
      ? await supabase.from("profiles").select("store_id").eq("id", user.id).single()
      : { data: null };
    storeId = profile?.store_id ?? null;
  }

  async function createOpeningStockBatch(medicineId: number, stock: StockInfo) {
    if (!storeId) return false;
    const { error: stockError } = await supabase.rpc("adjust_stock", {
      p_store_id: storeId,
      p_medicine_id: medicineId,
      p_quantity_delta: stock.quantity,
      p_reason: "opening_stock",
      p_batch_id: null,
      p_note: "Bulk import",
      p_batch_no: stock.batchNo,
      p_expiry_date: stock.expiryDate,
      p_mrp: stock.mrp,
      p_purchase_price: stock.cost,
    });
    return !stockError;
  }

  const { data: inserted, error } = await supabase
    .from("medicines")
    .insert(toInsert.map(({ data: d }) => toMedicineRow(d)))
    .select("id, name");

  if (!error) {
    // Correlate inserted rows back to candidates by exact name — safe now that
    // name is unique per store, and far safer than trusting INSERT...RETURNING
    // to preserve VALUES order for something this consequential.
    const idByName = new Map((inserted ?? []).map((row) => [row.name, row.id as number]));
    for (const candidate of toInsert) {
      if (!candidate.stock) continue;
      const medicineId = idByName.get(candidate.data.name);
      if (!medicineId) continue;
      const ok = await createOpeningStockBatch(medicineId, candidate.stock);
      if (ok) stockAdded += 1;
      else stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
    }

    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard/reports");
    return { imported: inserted?.length ?? toInsert.length, stockAdded, stockFailed, skippedDuplicates, skippedInvalid };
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
    const { data: insertedRow, error: rowError } = await supabase
      .from("medicines")
      .insert(toMedicineRow(candidate.data))
      .select("id")
      .single();
    if (rowError || !insertedRow) {
      if (uniqueViolationField(rowError)) {
        skippedDuplicates.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
      } else {
        skippedInvalid.push({ rowNumber: candidate.rowNumber, reason: "importFailed" });
      }
      continue;
    }
    importedCount += 1;
    if (candidate.stock) {
      const ok = await createOpeningStockBatch(insertedRow.id, candidate.stock);
      if (ok) stockAdded += 1;
      else stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
    }
  }

  if (importedCount > 0) {
    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard/reports");
  }
  return { imported: importedCount, stockAdded, stockFailed, skippedDuplicates, skippedInvalid };
}
