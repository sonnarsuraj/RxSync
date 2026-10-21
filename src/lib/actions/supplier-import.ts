"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, canEditInventory } from "@/lib/auth/get-profile";
import { applySupplierOpeningBalances, type OpeningItem } from "@/lib/opening-balance";
import { logAuditEvent } from "@/lib/audit";
import { CUSTOMER_IMPORT_MAX_AMOUNT, PHONE_PATTERN, customerKey } from "@/lib/import/customer-import-fields";
import type { ImportRowResult } from "@/lib/actions/customer-import";

// The supplier twin of customer-import.ts: same chunked, re-checked, repeatable, undoable import, for the money a
// store already owes its stockists (positive = the store owes the supplier). Only roles that may add suppliers
// (owner, pharmacist) can import: the database lets accountants set a balance on an existing supplier but not create one.

const MAX = CUSTOMER_IMPORT_MAX_AMOUNT;
const rowSchema = z.object({
  rowNumber: z.number().int().min(1),
  name: z.string().trim().min(1).max(200),
  phone: z.string().regex(PHONE_PATTERN).nullable(),
  address: z.string().trim().max(500).nullable(),
  gstNo: z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/).nullable(),
  openingBalance: z.number().finite().min(-MAX).max(MAX).nullable(),
});
const inputSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(300),
  applyToExisting: z.boolean(),
  fillMissing: z.boolean().optional(),
  dryRun: z.boolean(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  batchId: z.string().uuid().nullable().optional(),
  sourceName: z.string().trim().max(200).nullable().optional(),
});

export type SupplierImportChunkInput = z.input<typeof inputSchema>;
export type SupplierImportChunkResult = { error?: string; results: ImportRowResult[] };

export async function importSupplierChunk(input: SupplierImportChunkInput): Promise<SupplierImportChunkResult> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) return { error: "notAllowed", results: [] };
  const storeId = profile.store_id;

  const parsedInput = inputSchema.safeParse(input);
  if (!parsedInput.success) return { error: "invalidInput", results: [] };
  const { applyToExisting, dryRun, asOf, batchId, sourceName } = parsedInput.data;
  const fillMissing = parsedInput.data.fillMissing ?? false;
  if (!dryRun && !batchId) return { error: "invalidInput", results: [] };

  const results: ImportRowResult[] = [];
  type Row = z.infer<typeof rowSchema>;
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const raw of parsedInput.data.rows) {
    const r = rowSchema.safeParse(raw);
    if (!r.success) {
      results.push({ rowNumber: Number((raw as { rowNumber?: unknown })?.rowNumber) || 0, outcome: "invalid", balance: "none", code: "invalidInput" });
      continue;
    }
    const key = customerKey(r.data.phone, r.data.name);
    if (seen.has(key)) {
      results.push({ rowNumber: r.data.rowNumber, outcome: "invalid", balance: "none", code: "duplicateInFile" });
      continue;
    }
    seen.add(key);
    rows.push(r.data);
  }
  if (rows.length === 0) return { results };

  const supabase = await createClient();

  // ---- who already exists (name AND phone, like customers) ----
  const existing = new Map<string, { id: number; name: string }>();
  const phones = [...new Set(rows.map((r) => r.phone).filter((p): p is string => !!p))];
  if (phones.length > 0) {
    const { data, error } = await supabase.from("suppliers").select("id, name, phone").eq("store_id", storeId).in("phone", phones).order("id");
    if (error) return { error: "lookupFailed", results };
    for (const s of data ?? []) {
      const key = customerKey(s.phone, s.name);
      if (!existing.has(key)) existing.set(key, { id: s.id, name: s.name });
    }
  }
  if (rows.some((r) => !r.phone)) {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase.from("suppliers").select("id, name").eq("store_id", storeId).is("phone", null).order("id").range(from, to),
    );
    if (error) return { error: "lookupFailed", results };
    for (const s of data) {
      const key = customerKey(null, s.name);
      if (!existing.has(key)) existing.set(key, { id: s.id, name: s.name });
    }
  }

  const toCreate: Row[] = [];
  const existingRows: { row: Row; id: number; name: string }[] = [];
  for (const row of rows) {
    const hit = existing.get(customerKey(row.phone, row.name));
    if (hit) existingRows.push({ row, id: hit.id, name: hit.name });
    else toCreate.push(row);
  }

  // ---- check only ----
  if (dryRun) {
    const recorded = new Map<number, number>();
    const idsToCompare = existingRows.filter(({ row }) => applyToExisting && row.openingBalance !== null).map(({ id }) => id);
    if (idsToCompare.length > 0) {
      const { data, error } = await supabase
        .from("supplier_payable_transactions")
        .select("supplier_id, amount")
        .eq("store_id", storeId)
        .eq("is_opening", true)
        .in("supplier_id", idsToCompare);
      if (error) return { error: "lookupFailed", results };
      for (const t of data ?? []) recorded.set(t.supplier_id, Math.round(((recorded.get(t.supplier_id) ?? 0) + Number(t.amount)) * 100) / 100);
    }
    const fillable = fillMissing ? await loadFillable(supabase, storeId, existingRows.map((e) => e.id)) : null;
    for (const row of toCreate) {
      results.push({ rowNumber: row.rowNumber, outcome: "created", balance: row.openingBalance === null ? "none" : "set" });
    }
    for (const { row, id } of existingRows) {
      let balance: ImportRowResult["balance"] = "none";
      if (applyToExisting && row.openingBalance !== null) {
        balance = (recorded.get(id) ?? 0) === row.openingBalance ? "unchanged" : "set";
      }
      const filled = !!fillable && Object.keys(fillPatch(row, fillable.get(id))).length > 0;
      results.push({ rowNumber: row.rowNumber, outcome: "existing", balance, ...(filled ? { filled: true } : {}) });
    }
    return { results };
  }

  // ---- the batch ----
  {
    const { error: batchError } = await supabase
      .from("import_batches")
      .upsert(
        { id: batchId, store_id: storeId, kind: "suppliers", source_name: sourceName ?? null, created_by: profile.id },
        { onConflict: "id", ignoreDuplicates: true },
      );
    const { data: mine } = await supabase.from("import_batches").select("id, undone_at").eq("id", batchId as string).maybeSingle();
    if (batchError || !mine || mine.undone_at) return { error: "batchFailed", results };
  }

  // ---- create the new suppliers (all or none) ----
  const createdIds = new Map<string, number>();
  if (toCreate.length > 0) {
    const { data, error } = await supabase
      .from("suppliers")
      .insert(
        toCreate.map((r) => ({
          store_id: storeId,
          name: r.name,
          phone: r.phone,
          address: r.address,
          gst_no: r.gstNo,
          import_batch_id: batchId,
        })),
      )
      .select("id, name, phone");
    if (!error && data) for (const s of data) createdIds.set(customerKey(s.phone, s.name), s.id);
  }

  // ---- fill blanks on existing suppliers (never overwrites) ----
  const filledIds = new Set<number>();
  if (fillMissing && existingRows.length > 0) {
    const fillable = await loadFillable(supabase, storeId, existingRows.map((e) => e.id));
    const updates: { id: number; patch: Record<string, string | number> }[] = [];
    for (const { row, id } of existingRows) {
      const patch = fillPatch(row, fillable.get(id));
      if (Object.keys(patch).length > 0) updates.push({ id, patch });
    }
    // One UPDATE per supplier (an upsert cannot be used: id is a GENERATED ALWAYS identity column). At most 200 per call.
    await Promise.all(
      updates.map(async ({ id, patch }) => {
        const { error } = await supabase.from("suppliers").update(patch).eq("id", id).eq("store_id", storeId);
        if (!error) filledIds.add(id);
      }),
    );
  }

  // ---- opening balances ----
  const items: OpeningItem[] = [];
  const idByRow = new Map<number, number>();
  for (const row of toCreate) {
    const id = createdIds.get(customerKey(row.phone, row.name));
    if (id === undefined) continue;
    idByRow.set(row.rowNumber, id);
    if (row.openingBalance !== null) items.push({ customerId: id, amount: row.openingBalance, asOf, batchId });
  }
  for (const { row, id } of existingRows) {
    idByRow.set(row.rowNumber, id);
    if (applyToExisting && row.openingBalance !== null) items.push({ customerId: id, amount: row.openingBalance, asOf, batchId });
  }
  const balanceBySupplier = new Map<number, "set" | "unchanged" | "failed">();
  if (items.length > 0) {
    const { results: applied } = await applySupplierOpeningBalances(supabase, items);
    for (const a of applied) balanceBySupplier.set(a.customerId, a.status === "error" ? "failed" : a.status);
  }

  for (const row of toCreate) {
    const id = idByRow.get(row.rowNumber);
    if (id === undefined) {
      results.push({ rowNumber: row.rowNumber, outcome: "failed", balance: "none", code: "saveFailed" });
      continue;
    }
    results.push({
      rowNumber: row.rowNumber,
      outcome: "created",
      balance: row.openingBalance === null ? "none" : (balanceBySupplier.get(id) ?? "failed"),
    });
  }
  for (const { row, id } of existingRows) {
    results.push({
      rowNumber: row.rowNumber,
      outcome: "existing",
      balance: applyToExisting && row.openingBalance !== null ? (balanceBySupplier.get(id) ?? "failed") : "none",
      ...(filledIds.has(id) ? { filled: true } : {}),
    });
  }

  const count = (pred: (r: ImportRowResult) => boolean) => results.filter(pred).length;
  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "supplier.import",
    targetId: batchId,
    details: {
      rows: rows.length,
      created: count((r) => r.outcome === "created"),
      existing: count((r) => r.outcome === "existing"),
      failed: count((r) => r.outcome === "failed"),
      balancesSet: count((r) => r.balance === "set"),
      filled: count((r) => !!r.filled),
      applyToExisting,
      source: sourceName ?? null,
    },
  });

  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/outstanding");
  return { results };
}

type Fillable = { address: string | null; gst_no: string | null };

async function loadFillable(supabase: Awaited<ReturnType<typeof createClient>>, storeId: number, ids: number[]): Promise<Map<number, Fillable>> {
  const out = new Map<number, Fillable>();
  if (ids.length === 0) return out;
  const { data } = await supabase.from("suppliers").select("id, address, gst_no").eq("store_id", storeId).in("id", ids);
  for (const s of data ?? []) out.set(s.id, { address: s.address, gst_no: s.gst_no });
  return out;
}

function fillPatch(row: { address: string | null; gstNo: string | null }, current: Fillable | undefined): Record<string, string> {
  const patch: Record<string, string> = {};
  if (!current) return patch;
  if (!current.address && row.address) patch.address = row.address;
  if (!current.gst_no && row.gstNo) patch.gst_no = row.gstNo;
  return patch;
}

/** Names and phones of the store's suppliers, for the importer's similar-name warning. */
export async function loadSupplierIndex(): Promise<{ error?: string; customers: [string, string | null][] }> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) return { error: "notAllowed", customers: [] };
  const supabase = await createClient();
  const { data, error } = await fetchAllRows(
    (from, to) => supabase.from("suppliers").select("name, phone").eq("store_id", profile.store_id!).order("id").range(from, to),
    { maxRows: 20_000 },
  );
  if (error) return { error: "lookupFailed", customers: [] };
  return { customers: data.map((s) => [s.name as string, (s.phone as string | null) ?? null]) };
}

export type UndoSupplierImportResult = { error?: string; deleted?: number; kept?: number; reversed?: number };

export async function undoSupplierImport(batchId: string): Promise<UndoSupplierImportResult> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) return { error: "notAllowed" };
  if (!z.string().uuid().safeParse(batchId).success) return { error: "invalidInput" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("undo_supplier_import", { p_batch_id: batchId });
  if (error) {
    if (/already undone/.test(error.message)) return { error: "alreadyUndone" };
    if (/not found/.test(error.message)) return { error: "importNotFound" };
    return { error: "undoFailed" };
  }
  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/suppliers/import");
  revalidatePath("/dashboard/outstanding");
  const r = data as { deleted: number; kept: number; reversed: number };
  return { deleted: r.deleted, kept: r.kept, reversed: r.reversed };
}
