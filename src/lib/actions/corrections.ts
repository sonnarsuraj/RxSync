"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";

// Correction tools: Cancel bill, Edit batch, Reverse payment. Each one is a
// thin wrapper over a SECURITY DEFINER RPC (migration
// 20261001151731_cancel_sale_edit_batch_reverse_payments.sql) that does the
// role check, the ledger/stock reconciliation, and the audit_logs write
// atomically — nothing here mutates tables directly.

export type CorrectionResult = { error?: string };

const reasonSchema = z.string().trim().min(1).max(300);

const cancelSaleSchema = z.object({
  saleId: z.number().int(),
  reason: reasonSchema,
});

export async function cancelSale(input: z.infer<typeof cancelSaleSchema>): Promise<CorrectionResult> {
  const parsed = cancelSaleSchema.safeParse(input);
  if (!parsed.success) return { error: "reasonRequired" };

  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_sale", {
    p_store_id: profile.store_id,
    p_sale_id: parsed.data.saleId,
    p_reason: parsed.data.reason,
  });

  if (error) {
    if (error.message.includes("owner or pharmacist")) return { error: "notAuthorized" };
    if (error.message.includes("has returns")) return { error: "saleHasReturns" };
    if (error.message.includes("completed sale")) return { error: "alreadyCancelled" };
    if (error.message.includes("not found")) return { error: "saleNotFound" };
    return { error: "saveFailed" };
  }

  revalidatePath(`/dashboard/sales/${parsed.data.saleId}/invoice`);
  revalidatePath("/dashboard/customers", "layout");
  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard");
  return {};
}

const batchSchema = z.object({
  batchId: z.number().int(),
  batchNo: z.string().trim().min(1).max(50),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mrp: z.number().min(0).max(9999999),
});

export async function updateBatchDetails(input: z.infer<typeof batchSchema>): Promise<CorrectionResult> {
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };

  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_batch_details", {
    p_batch_id: parsed.data.batchId,
    p_batch_no: parsed.data.batchNo,
    p_expiry_date: parsed.data.expiryDate,
    p_mrp: parsed.data.mrp,
  });

  if (error) {
    if (error.message.includes("duplicate batch")) return { error: "duplicateBatchNo" };
    if (error.message.includes("owner or pharmacist")) return { error: "notAuthorized" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  return {};
}

const reverseSchema = z.object({
  transactionId: z.number().int(),
  reason: reasonSchema,
});

function mapReverseError(message: string): string {
  if (message.includes("already reversed")) return "alreadyReversed";
  if (message.includes("standalone payment")) return "cannotReverseLinkedPayment";
  if (message.includes("not allowed")) return "notAuthorized";
  return "saveFailed";
}

export async function reverseCustomerPayment(
  input: z.infer<typeof reverseSchema> & { customerId: number },
): Promise<CorrectionResult> {
  const parsed = reverseSchema.safeParse(input);
  if (!parsed.success) return { error: "reasonRequired" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_customer_payment", {
    p_transaction_id: parsed.data.transactionId,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: mapReverseError(error.message) };

  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${input.customerId}`);
  revalidatePath("/dashboard/outstanding");
  revalidatePath("/dashboard/ledger");
  return {};
}

export async function reverseSupplierPayment(
  input: z.infer<typeof reverseSchema> & { supplierId: number },
): Promise<CorrectionResult> {
  const parsed = reverseSchema.safeParse(input);
  if (!parsed.success) return { error: "reasonRequired" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_supplier_payment", {
    p_transaction_id: parsed.data.transactionId,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: mapReverseError(error.message) };

  revalidatePath("/dashboard/suppliers");
  revalidatePath(`/dashboard/suppliers/${input.supplierId}`);
  revalidatePath("/dashboard/outstanding");
  revalidatePath("/dashboard/ledger");
  return {};
}

// ---------------------------------------------------------------------------
// Second batch (migration 20261001162417_merge_undo_bulk_tools.sql)
// ---------------------------------------------------------------------------

const idPairSchema = z.object({
  sourceId: z.number().int(),
  targetId: z.number().int(),
});

// Deactivating hides a customer from billing/payment pickers and the default
// list; their bills and ledger stay intact. Plain RLS-scoped update — the
// customers_update policy already limits it to this store.
export async function setCustomerActive(customerId: number, active: boolean): Promise<CorrectionResult> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || profile.role === "staff") return { error: "notAuthorized" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({ is_active: active })
    .eq("id", customerId)
    .eq("store_id", profile.store_id);
  if (error) return { error: "saveFailed" };

  revalidatePath("/dashboard/customers", "layout");
  revalidatePath("/dashboard/billing");
  return {};
}

export async function mergeCustomers(input: z.infer<typeof idPairSchema>): Promise<CorrectionResult> {
  const parsed = idPairSchema.safeParse(input);
  if (!parsed.success || parsed.data.sourceId === parsed.data.targetId) return { error: "invalidInput" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_customers", {
    p_source_id: parsed.data.sourceId,
    p_target_id: parsed.data.targetId,
  });
  if (error) {
    if (error.message.includes("owner or pharmacist")) return { error: "notAuthorized" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/customers", "layout");
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/outstanding");
  return {};
}

export async function reactivateMedicine(medicineId: number): Promise<CorrectionResult> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !["owner", "pharmacist", "platform_admin"].includes(profile.role)) {
    return { error: "notAuthorized" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("medicines")
    .update({ is_active: true })
    .eq("id", medicineId)
    .eq("store_id", profile.store_id);
  if (error) {
    // medicines_store_name_key only covers active rows — an active medicine
    // with the same name already exists, so merging is the right fix.
    if (error.code === "23505") return { error: "activeNameConflict" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/inventory");
  return {};
}

export async function mergeMedicines(input: z.infer<typeof idPairSchema>): Promise<CorrectionResult> {
  const parsed = idPairSchema.safeParse(input);
  if (!parsed.success || parsed.data.sourceId === parsed.data.targetId) return { error: "invalidInput" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_medicines", {
    p_source_id: parsed.data.sourceId,
    p_target_id: parsed.data.targetId,
  });
  if (error) {
    if (error.message.includes("pack size or unit")) return { error: "packMismatch" };
    if (error.message.includes("owner or pharmacist")) return { error: "notAuthorized" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/billing");
  return {};
}

const undoAdjustmentSchema = z.object({
  adjustmentId: z.number().int(),
  reason: reasonSchema,
});

export async function undoStockAdjustment(
  input: z.infer<typeof undoAdjustmentSchema>,
): Promise<CorrectionResult> {
  const parsed = undoAdjustmentSchema.safeParse(input);
  if (!parsed.success) return { error: "reasonRequired" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_stock_adjustment", {
    p_adjustment_id: parsed.data.adjustmentId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    if (error.message.includes("already undone")) return { error: "alreadyUndone" };
    if (error.message.includes("insufficient stock")) return { error: "insufficientStockToUndo" };
    if (error.message.includes("cannot itself be undone")) return { error: "cannotUndoUndo" };
    if (error.message.includes("not authorized")) return { error: "notAuthorized" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/inventory");
  return {};
}

const bulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("deactivate"), ids: z.array(z.number().int()).min(1).max(500) }),
  z.object({
    action: z.literal("gst"),
    ids: z.array(z.number().int()).min(1).max(500),
    value: z.union([z.literal(0), z.literal(5), z.literal(18)]),
  }),
  z.object({
    action: z.literal("price_percent"),
    ids: z.array(z.number().int()).min(1).max(500),
    value: z.number().min(-90).max(200).refine((v) => v !== 0),
  }),
]);

export type BulkMedicineResult = { error?: string; updated?: number; capped?: number; skippedWithStock?: number };

export async function bulkUpdateMedicines(input: z.infer<typeof bulkSchema>): Promise<BulkMedicineResult> {
  const parsed = bulkSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bulk_update_medicines", {
    p_ids: parsed.data.ids,
    p_action: parsed.data.action,
    p_value: "value" in parsed.data ? parsed.data.value : null,
  });
  if (error) {
    if (error.message.includes("owner or pharmacist")) return { error: "notAuthorized" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/billing");
  const result = (data ?? {}) as { updated?: number; capped?: number; skipped_with_stock?: number };
  return { updated: result.updated ?? 0, capped: result.capped ?? 0, skippedWithStock: result.skipped_with_stock ?? 0 };
}
