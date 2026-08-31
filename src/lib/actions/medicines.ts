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

// Re-add `metadata_needs_review: false` here once migration
// 20260831180000_medicine_metadata_review_flag_and_cleanup.sql is actually
// pushed live — confirmed via direct DB check that it is NOT yet applied.
// Including it before the column exists makes every insert/update on this
// table fail outright (Supabase rejects unknown columns), which would break
// Add/Edit Medicine platform-wide. See brain.md.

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
    if (violation === "name" || violation === "barcode") {
      // Smart Merge: Find existing medicine in this store and merge missing metadata fields smartly.
      // NOT supabase.rpc("current_store_id") — that function lives in the `private`
      // schema, which PostgREST never exposes; the call silently returns null on
      // every request, so this filter was a no-op (harmless only because RLS's own
      // store_id scoping on `medicines` happened to cover for it — but the intent
      // here was an explicit filter, not "hope RLS is enough"). Same pattern as the
      // fix in lib/actions/billing.ts.
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { data: callerProfile } = user
        ? await supabase.from("profiles").select("store_id").eq("id", user.id).single()
        : { data: null };
      const currentStoreId = callerProfile?.store_id;
      let existingQuery = supabase.from("medicines").select("id, name, generic_name, company, category, hsn_code, unit_label, gst_percent");
      if (currentStoreId) existingQuery = existingQuery.eq("store_id", currentStoreId);

      if (violation === "name") {
        existingQuery = existingQuery.eq("name", d.name);
      } else {
        existingQuery = existingQuery.eq("barcode", d.barcode!);
      }

      const { data: existingRow } = await existingQuery.maybeSingle();

      if (existingRow) {
        const updates: Record<string, any> = {};
        if (!existingRow.generic_name && d.genericName) updates.generic_name = d.genericName;
        if (!existingRow.company && d.company) updates.company = d.company;
        if (!existingRow.category && d.category) updates.category = d.category;
        if (!existingRow.hsn_code && d.hsnCode) updates.hsn_code = d.hsnCode;

        if (Object.keys(updates).length > 0) {
          await supabase.from("medicines").update(updates).eq("id", existingRow.id);
        }

        revalidatePath("/dashboard/inventory");
        return {
          success: {
            id: existingRow.id,
            name: existingRow.name,
            unit_label: existingRow.unit_label,
            gst_percent: existingRow.gst_percent,
          },
        };
      }
    }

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

export async function bulkImportMedicines(
  rows: BulkImportRow[],
  openingStockExpiry?: string,
): Promise<BulkImportResult> {
  const supabase = await createClient();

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
    .select("id, name, barcode, generic_name, company, category, hsn_code")
    .eq("is_active", true);

  const existingMap = new Map<string, { id: number; generic_name: string | null; company: string | null; category: string | null; hsn_code: string | null }>();
  const existingNames = new Set<string>();
  const existingBarcodes = new Set<string>();

  (existing ?? []).forEach((m) => {
    const nameKey = normalizeText(m.name);
    existingNames.add(nameKey);
    existingMap.set(nameKey, m);
    if (m.barcode) existingBarcodes.add(m.barcode);
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("store_id").eq("id", user.id).single()
    : { data: null };
  const storeId = profile?.store_id ?? null;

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

  const toInsert: typeof candidates = [];
  const seenNamesInBatch = new Set<string>();
  const seenBarcodesInBatch = new Set<string>();

  for (const candidate of candidates) {
    const nameKey = normalizeText(candidate.data.name);
    const existingRec = existingMap.get(nameKey);

    if (existingRec || seenNamesInBatch.has(nameKey)) {
      if (existingRec) {
        // Smart Merge Metadata: Update missing generic_name, company, or hsn_code on existing medicine
        const updates: Record<string, any> = {};
        if (!existingRec.generic_name && candidate.data.genericName) updates.generic_name = candidate.data.genericName;
        if (!existingRec.company && candidate.data.company) updates.company = candidate.data.company;
        if (!existingRec.hsn_code && candidate.data.hsnCode) updates.hsn_code = candidate.data.hsnCode;

        if (Object.keys(updates).length > 0) {
          await supabase.from("medicines").update(updates).eq("id", existingRec.id);
        }

        // Smart Merge Stock: Add opening stock batch to the existing medicine if present
        if (candidate.stock) {
          const ok = await createOpeningStockBatch(existingRec.id, candidate.stock);
          if (ok) {
            stockAdded++;
          } else {
            stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
          }
        }
      }

      skippedDuplicates.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
      continue;
    }
    seenNamesInBatch.add(nameKey);

    const barcode = candidate.data.barcode?.trim() || null;
    if (barcode && (existingBarcodes.has(barcode) || seenBarcodesInBatch.has(barcode))) {
      candidate.data.barcode = undefined;
    } else if (barcode) {
      seenBarcodesInBatch.add(barcode);
    }

    toInsert.push(candidate);
  }

  if (toInsert.length === 0) {
    revalidatePath("/dashboard/inventory");
    return { imported: 0, stockAdded, stockFailed, skippedDuplicates, skippedInvalid };
  }

  const { data: inserted, error } = await supabase
    .from("medicines")
    .insert(toInsert.map(({ data: d }) => toMedicineRow(d)))
    .select("id, name");

  if (!error) {
    const insertedByName = new Map<string, number>();
    (inserted ?? []).forEach((m) => {
      insertedByName.set(normalizeText(m.name), m.id);
    });

    for (const candidate of toInsert) {
      if (!candidate.stock) continue;
      const medicineId = insertedByName.get(normalizeText(candidate.data.name));
      if (!medicineId) {
        stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
        continue;
      }
      const ok = await createOpeningStockBatch(medicineId, candidate.stock);
      if (ok) {
        stockAdded++;
      } else {
        stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
      }
    }
  }

  revalidatePath("/dashboard/inventory");

  return {
    imported: error ? 0 : inserted?.length ?? 0,
    stockAdded,
    stockFailed,
    skippedDuplicates,
    skippedInvalid,
  };
}

export type MasterCatalogSuggestion = {
  name: string;
  genericName?: string | null;
  company?: string | null;
  category?: string | null;
  hsnCode?: string | null;
  gstPercent: number | null;
  packSize: number;
  unitLabel: string;
  barcode?: string | null;
};

export async function searchMasterCatalog(query: string): Promise<MasterCatalogSuggestion[]> {
  const q = query.trim();
  if (!q) return [];

  const supabase = await createClient();

  // 1. Search local platform master catalog (medicines table across all stores)
  const { data } = await supabase
    .from("medicines")
    .select("id, name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, barcode")
    .or(`name.ilike.%${q}%,generic_name.ilike.%${q}%,barcode.ilike.%${q}%`)
    .limit(10);

  const suggestions: MasterCatalogSuggestion[] = [];

  const seen = new Set<string>();

  if (data) {
    for (const item of data) {
      const key = item.name.toLowerCase().trim();
      if (!seen.has(key)) {
        seen.add(key);
        suggestions.push({
          name: item.name,
          genericName: item.generic_name,
          company: item.company,
          category: item.category,
          hsnCode: item.hsn_code,
          gstPercent: item.gst_percent ?? 5,
          packSize: item.pack_size ?? 1,
          unitLabel: item.unit_label || "unit",
          barcode: item.barcode,
        });
      }
    }
  }

  // 2. Shared, curated reference catalog (drug_reference_catalog) — genuinely
  // cross-tenant, unlike the store-scoped medicines search above (RLS keeps that
  // one limited to the calling store's own entries despite what the old comment
  // claimed). Starts empty; ready for a real, verified data source when one exists
  // (see brain.md — no free, comprehensive, legally-clean bulk source was found).
  if (suggestions.length < 10) {
    const { data: refData } = await supabase
      .from("drug_reference_catalog")
      .select("name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label")
      .ilike("name", `%${q}%`)
      .limit(10 - suggestions.length);

    for (const item of refData ?? []) {
      const key = item.name.toLowerCase().trim();
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push({
        name: item.name,
        genericName: item.generic_name,
        company: item.company,
        category: item.category,
        hsnCode: item.hsn_code,
        gstPercent: item.gst_percent,
        packSize: item.pack_size ?? 1,
        unitLabel: item.unit_label || "unit",
        barcode: null,
      });
    }
  }

  // 3. Fallback to NIH RxNav Open Drug Name Auto-Complete API if still short on
  // suggestions — weakest source (near-zero real Indian brand coverage, verified
  // earlier), tried last and only to fill remaining gaps.
  if (suggestions.length < 5) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const url = `https://rxnav.nlm.nih.gov/REST/drugs.json?name=${encodeURIComponent(q)}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (res.ok) {
        const json = await res.json();
        const groups = json?.drugGroup?.conceptGroup || [];
        for (const grp of groups) {
          const props = grp.conceptProperties || [];
          for (const prop of props) {
            if (prop.name) {
              const nameKey = prop.name.toLowerCase().trim();
              if (!seen.has(nameKey) && suggestions.length < 15) {
                seen.add(nameKey);
                suggestions.push({
                  name: prop.name,
                  genericName: prop.syn || prop.name,
                  company: null,
                  category: null,
                  hsnCode: null,
                  gstPercent: null,
                  packSize: 10,
                  unitLabel: "tablet",
                  barcode: null,
                });
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn("RxNav API search skipped or timed out:", err);
    }
  }

  return suggestions;
}
