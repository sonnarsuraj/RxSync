"use server";

import { canonicalCompany, storedSpelling, type CompanyCount } from "@/lib/company-names";
import { loadStoreCompanies, tallyCompanies } from "@/lib/store-companies";
import { formFields } from "@/lib/utils";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { medicineSchema, firstZodErrorCode, type MedicineInput } from "@/lib/validators";
import { normalizeText } from "@/lib/import/medicine-import-fields";
import { requireInventoryEditor } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { isDrugSchedule } from "@/lib/compliance";
import { contributeToCatalog } from "@/lib/catalog-contribute";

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

/** Schedule H / H1 / X / NDPS flag from the form. undefined = field not posted (leave unchanged); "" = cleared. */
function parseDrugSchedule(formData: FormData): string | null | undefined {
  if (!formData.has("drugSchedule")) return undefined;
  const v = String(formData.get("drugSchedule") ?? "").trim();
  return isDrugSchedule(v) ? v : null;
}

function toMedicineRow(d: MedicineInput, drugSchedule?: string | null) {
  return {
    ...(drugSchedule === undefined ? {} : { drug_schedule: drugSchedule }),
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
    rack_location: d.rackLocation || null,
    reorder_level: d.reorderLevel,
    prescription_required: d.prescriptionRequired,
    // Saving through the real form is the store owner reviewing/confirming
    // whatever category/HSN/generic-name is currently in it — clears any
    // "auto-guessed, please verify" flag from a heuristic enrichment pass.
    // Migration 20260831180000 is now live (verified) — safe to include.
    metadata_needs_review: false,
  };
}

export type MedicineFormState = {
  error?: string;
  success?: boolean | { id: number; name: string; unit_label: string; gst_percent: number };
  fields?: Record<string, string>;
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
    rackLocation: formData.get("rackLocation") || undefined,
    reorderLevel: formData.get("reorderLevel") || 0,
    prescriptionRequired: formData.get("prescriptionRequired") === "on",
  });
}

export async function createMedicine(
  _prevState: MedicineFormState,
  formData: FormData,
): Promise<MedicineFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const editor = await requireInventoryEditor();
  if (!editor) return { error: "saveFailed", fields };
  const parsed = parseMedicineForm(formData);
  if (!parsed.success) return { error: "invalidInput", fields };
  const d = parsed.data;

  const supabase = await createClient();
  // One company, one spelling: "Ayulab Pvt Ltd" is saved as the store's existing "AYULAB" (case, dots, spacing and
  // "Pvt Ltd" never make a different company). A likely typo is NOT changed here; the form asks about it.
  if (d.company && editor.store_id) {
    const list = await loadStoreCompanies(supabase, editor.store_id);
    d.company = storedSpelling(canonicalCompany(d.company, list), list) ?? undefined;
  }
  const { data, error } = await supabase
    .from("medicines")
    .insert(toMedicineRow(d, parseDrugSchedule(formData)))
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
      let existingQuery = supabase.from("medicines").select("id, name, generic_name, company, category, hsn_code, rack_location, unit_label, gst_percent");
      if (currentStoreId) existingQuery = existingQuery.eq("store_id", currentStoreId);

      if (violation === "name") {
        existingQuery = existingQuery.eq("name", d.name);
      } else {
        existingQuery = existingQuery.eq("barcode", d.barcode!);
      }

      const { data: existingRow } = await existingQuery.maybeSingle();

      if (existingRow) {
        const updates: Record<string, string | number | boolean | null> = {};
        if (!existingRow.generic_name && d.genericName) updates.generic_name = d.genericName;
        if (!existingRow.company && d.company) updates.company = d.company;
        if (!existingRow.category && d.category) updates.category = d.category;
        if (!existingRow.hsn_code && d.hsnCode) updates.hsn_code = d.hsnCode;
        if (!existingRow.rack_location && d.rackLocation) updates.rack_location = d.rackLocation;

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

  // Tell the shared catalog about it (identity only). It becomes visible to other stores once a second store adds the
  // same medicine; after() keeps it off the save's critical path.
  after(() =>
    contributeToCatalog(editor.store_id, [
      { name: d.name, company: d.company, generic_name: d.genericName, category: d.category, pack_size: d.packSize, unit_label: d.unitLabel },
    ]),
  );

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");
  return { success: data };
}

export async function updateMedicine(
  medicineId: number,
  _prevState: MedicineFormState,
  formData: FormData,
): Promise<MedicineFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const profile = await requireInventoryEditor();
  if (!profile) return { error: "saveFailed", fields };
  const parsed = parseMedicineForm(formData);
  if (!parsed.success) return { error: "invalidInput", fields };
  const d = parsed.data;

  const supabase = await createClient();
  // Same rule as createMedicine. The medicine being edited is left out of the count, so correcting the only medicine
  // spelled a certain way isn't snapped back to that spelling.
  if (d.company && profile.store_id) {
    const list = await loadStoreCompanies(supabase, profile.store_id, medicineId);
    d.company = storedSpelling(canonicalCompany(d.company, list), list) ?? undefined;
  }
  const { error } = await supabase
    .from("medicines")
    .update(toMedicineRow(d, parseDrugSchedule(formData)))
    .eq("id", medicineId)
    .eq("store_id", profile.store_id);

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

/**
 * Attaches a scanned barcode to an existing medicine — the counter flow when a
 * pack's barcode isn't in the catalog yet (the medicine was added by name). Only
 * fills an EMPTY barcode: a medicine that already has one is left untouched, so a
 * mistaken pick can never silently overwrite a working barcode.
 */
export async function linkBarcodeToMedicine(
  medicineId: number,
  barcode: string,
): Promise<{ error?: "notAllowed" | "invalidInput" | "duplicateBarcode" | "alreadyLinked" | "saveFailed" }> {
  const profile = await requireInventoryEditor();
  if (!profile) return { error: "notAllowed" };

  const code = barcode.trim();
  if (!Number.isInteger(medicineId) || !code || code.length > 64) return { error: "invalidInput" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("medicines")
    .update({ barcode: code })
    .eq("id", medicineId)
    .eq("store_id", profile.store_id)
    .is("barcode", null)
    .select("id");

  if (error) {
    return { error: uniqueViolationField(error) === "barcode" ? "duplicateBarcode" : "saveFailed" };
  }
  if (!data || data.length === 0) return { error: "alreadyLinked" };

  revalidatePath("/dashboard/inventory");
  return {};
}

export async function deactivateMedicine(medicineId: number) {
  const profile = await requireInventoryEditor();
  if (!profile) return { error: "deleteFailed" };

  const supabase = await createClient();
  // A deactivated medicine disappears from billing, so any stock still on the shelf would be stranded and invisible.
  const { data: stockRows } = await supabase
    .from("medicine_batches")
    .select("quantity_on_hand")
    .eq("medicine_id", medicineId)
    .eq("store_id", profile.store_id as number)
    .gt("quantity_on_hand", 0)
    .limit(1);
  if (stockRows && stockRows.length > 0) return { error: "hasStock" };

  const { error } = await supabase
    .from("medicines")
    .update({ is_active: false })
    .eq("id", medicineId)
    .eq("store_id", profile.store_id);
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
  error?: string;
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
  const profile = await requireInventoryEditor();
  if (!profile) {
    return { imported: 0, stockAdded: 0, stockFailed: [], skippedDuplicates: [], skippedInvalid: [], error: "forbidden" };
  }
  const storeId = profile.store_id;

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

  // Every medicine of the store, read page by page (PostgREST silently stops at 1000 rows: a bigger store would get
  // duplicates inserted and miss company spellings). Inactive ones count for the company spellings (as in
  // loadStoreCompanies); duplicate matching below stays active-only. A failed read stops the import rather than
  // treating the store as empty.
  const { data: allExisting, error: existingError } = await fetchAllRows<{
    id: number;
    name: string;
    barcode: string | null;
    generic_name: string | null;
    company: string | null;
    category: string | null;
    hsn_code: string | null;
    rack_location: string | null;
    is_active: boolean;
  }>((from, to) =>
    supabase
      .from("medicines")
      .select("id, name, barcode, generic_name, company, category, hsn_code, rack_location, is_active")
      .eq("store_id", storeId)
      .order("id")
      .range(from, to),
  );
  if (existingError) {
    return { imported: 0, stockAdded, stockFailed, skippedDuplicates, skippedInvalid, error: "loadFailed" };
  }
  const existing = allExisting.filter((m) => m.is_active);

  const existingMap = new Map<string, { id: number; generic_name: string | null; company: string | null; category: string | null; hsn_code: string | null; rack_location: string | null }>();
  const existingNames = new Set<string>();
  const existingBarcodes = new Set<string>();

  existing.forEach((m) => {
    const nameKey = normalizeText(m.name);
    existingNames.add(nameKey);
    existingMap.set(nameKey, m);
  });
  // Barcodes from inactive medicines too: medicines_store_barcode_key is unique per store over ALL rows (unlike the
  // name index, active rows only), so reusing a removed medicine's barcode would fail the whole insert below.
  allExisting.forEach((m) => {
    if (m.barcode) existingBarcodes.add(m.barcode);
  });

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
  // Deferred, not awaited inline — a 500-row import with 200 duplicate
  // rows previously paid 200 sequential network round-trips just for this
  // loop (metadata update + opening-stock RPC, one row at a time) before
  // even reaching the bulk insert below. Each row here is independent
  // (different medicine id, no shared state), so they're collected and
  // run concurrently in batches after the loop instead.
  const duplicateSideEffects: (() => Promise<void>)[] = [];

  // One company, one spelling, across the store AND the file: each row reuses an existing spelling of its company
  // (same name apart from case, dots, spacing, "Pvt Ltd"); a company new to the store is added to the list, so later
  // rows in the same file spell it the same way.
  const companyList: CompanyCount[] = tallyCompanies(allExisting);
  for (const candidate of candidates) {
    if (!candidate.data.company) continue;
    const name = canonicalCompany(candidate.data.company, companyList);
    candidate.data.company = storedSpelling(name, companyList) ?? undefined;
    if (!name) continue;
    const known = companyList.find((c) => c.name === name);
    if (known) known.count++;
    else companyList.push({ name, count: 1 });
  }

  for (const candidate of candidates) {
    const nameKey = normalizeText(candidate.data.name);
    const existingRec = existingMap.get(nameKey);

    if (existingRec || seenNamesInBatch.has(nameKey)) {
      if (existingRec) {
        // Smart Merge Metadata: Update missing generic_name, company, or hsn_code on existing medicine
        const updates: Record<string, string | number | boolean | null> = {};
        if (!existingRec.generic_name && candidate.data.genericName) updates.generic_name = candidate.data.genericName;
        if (!existingRec.company && candidate.data.company) updates.company = candidate.data.company;
        if (!existingRec.hsn_code && candidate.data.hsnCode) updates.hsn_code = candidate.data.hsnCode;
        if (!existingRec.rack_location && candidate.data.rackLocation) updates.rack_location = candidate.data.rackLocation;

        duplicateSideEffects.push(async () => {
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
        });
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

  // Capped concurrency (not a single unbounded Promise.all) so a huge
  // import doesn't fire hundreds of simultaneous connections at Supabase's
  // pooler at once — 20 in flight at a time is a comfortable middle ground
  // between "500 sequential round-trips" and "500 all at once".
  const CONCURRENCY = 20;
  for (let i = 0; i < duplicateSideEffects.length; i += CONCURRENCY) {
    await Promise.all(duplicateSideEffects.slice(i, i + CONCURRENCY).map((run) => run()));
  }

  if (toInsert.length === 0) {
    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard");
    return { imported: 0, stockAdded, stockFailed, skippedDuplicates, skippedInvalid };
  }

  const { data: inserted, error } = await supabase
    .from("medicines")
    .insert(toInsert.map(({ data: d }) => toMedicineRow(d)))
    .select("id, name");

  if (!error) {
    // New medicines only (not the duplicates merged above): same identity-only contribution as the single add form.
    after(() =>
      contributeToCatalog(
        storeId,
        toInsert.map(({ data: d }) => ({
          name: d.name,
          company: d.company,
          generic_name: d.genericName,
          category: d.category,
          pack_size: d.packSize,
          unit_label: d.unitLabel,
        })),
      ),
    );

    const insertedByName = new Map<string, number>();
    (inserted ?? []).forEach((m) => {
      insertedByName.set(normalizeText(m.name), m.id);
    });

    const newStockSideEffects = toInsert
      .filter((candidate) => candidate.stock)
      .map((candidate) => async () => {
        const medicineId = insertedByName.get(normalizeText(candidate.data.name));
        if (!medicineId) {
          stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
          return;
        }
        const ok = await createOpeningStockBatch(medicineId, candidate.stock!);
        if (ok) {
          stockAdded++;
        } else {
          stockFailed.push({ rowNumber: candidate.rowNumber, name: candidate.data.name });
        }
      });

    // Same capped-concurrency approach as the duplicate-merge loop above.
    for (let i = 0; i < newStockSideEffects.length; i += CONCURRENCY) {
      await Promise.all(newStockSideEffects.slice(i, i + CONCURRENCY).map((run) => run()));
    }
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");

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
  // From the Jan Aushadhi (PMBI) generic list: a generic product, not a brand, so the form doesn't copy "PMBI" in as the company.
  isGeneric?: boolean;
  // Added by stores (two different stores added it), not from a verified source: shown below verified ones and labelled.
  isCommunity?: boolean;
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
  // A term made only of wildcard characters sanitises to "", which would match the whole catalog.
  const term = q.replace(/[%_\\]/g, " ").trim();
  if (suggestions.length < 10 && term.length > 0) {
    // With a large catalog an unordered %q% search returns arbitrary rows, so names that START with the
    // typed text come first, then names that merely contain it. Wildcards in q are neutralised.
    const refCols = "name, generic_name, company, category, hsn_code, gst_percent, pack_size, unit_label, source";
    const room = 10 - suggestions.length;
    const { data: prefixRows } = await supabase
      .from("drug_reference_catalog")
      .select(refCols)
      .ilike("name", `${term}%`)
      .order("name")
      .limit(400);
    let refData = prefixRows ?? [];
    // Verified rows (government lists, the loaded brand list) always rank above rows the stores added themselves.
    const communityRank = (row: { source?: string | null }) => (row.source === "community" ? 1 : 0);
    // While the user is still typing the brand name (no space yet), alphabetical order buries the brands people
    // actually mean. There is no sales data, so a brand with many variants (strengths, forms) stands in for
    // "well known": show one row per brand, biggest brand families first. Once they type past the first word
    // ("augmentin 6") the list is plain alphabetical so every variant is reachable.
    if (!/\s/.test(term) && refData.length > 1) {
      const families = new Map<string, typeof refData>();
      for (const row of refData) {
        const family = row.name.toLowerCase().split(/[\s\d/(,-]/)[0] || row.name.toLowerCase();
        families.set(family, [...(families.get(family) ?? []), row]);
      }
      const typedBrand = families.get(term.toLowerCase());
      if (families.size > 1 || typedBrand) {
        const others = [...families.entries()]
          .filter(([key]) => key !== term.toLowerCase())
          .map(([, rows]) => rows)
          .sort(
            (a, b) =>
              Math.min(...a.map(communityRank)) - Math.min(...b.map(communityRank)) ||
              b.length - a.length ||
              a[0].name.localeCompare(b[0].name),
          )
          // The brand's representative: a verified row over a community one, then the shortest name.
          .map((rows) =>
            rows.reduce(
              (best, r) =>
                communityRank(r) < communityRank(best) || (communityRank(r) === communityRank(best) && r.name.length < best.name.length)
                  ? r
                  : best,
            ),
          );
        // The brand typed in full ("augmentin") lists all its own variants first, then other brands.
        refData = [
          ...(typedBrand ? [...typedBrand].sort((a, b) => communityRank(a) - communityRank(b) || a.name.length - b.name.length) : []),
          ...others,
        ];
      }
    }
    // Stable: verified first, community after (also while typing a longer, alphabetical search).
    refData = [...refData.filter((r) => communityRank(r) === 0), ...refData.filter((r) => communityRank(r) === 1)].slice(0, room);
    if (refData.length < room) {
      const { data: containsRows } = await supabase
        .from("drug_reference_catalog")
        .select(refCols)
        .ilike("name", `%${term}%`)
        .order("name")
        .limit(room * 3);
      refData = [...refData, ...(containsRows ?? [])];
    }

    for (const item of refData) {
      if (suggestions.length >= 10) break;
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
        isGeneric: typeof item.source === "string" && item.source.startsWith("pmbi:"),
        isCommunity: item.source === "community",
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

/**
 * Sets the GST rate on many medicines at once (Inventory -> GST check). Affects bills made from now
 * on only: every existing bill keeps the rate it was issued with. Owner/pharmacist only, scoped to
 * the caller's own store, and recorded in the audit log because it changes tax on future bills.
 */
export async function updateMedicineGstRates(
  medicineIds: number[],
  rate: number,
): Promise<{ error?: "notAllowed" | "invalidInput" | "saveFailed"; updated?: number }> {
  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAllowed" };

  const ids = [...new Set(medicineIds)].filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0 || ids.length > 1000 || ![0, 5, 18].includes(rate)) return { error: "invalidInput" };

  const supabase = await createClient();
  let updated = 0;
  // Chunked so the id list never makes the request URL too long.
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("medicines")
      .update({ gst_percent: rate })
      .in("id", ids.slice(i, i + 200))
      .eq("store_id", profile.store_id)
      .select("id");
    if (error) return { error: "saveFailed", updated };
    updated += data?.length ?? 0;
  }

  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "inventory.gst_rates_updated",
    details: { rate, medicines: updated },
  });

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/billing");
  return { updated };
}
