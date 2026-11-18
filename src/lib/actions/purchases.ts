"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { reportUnmappedRpcError } from "@/lib/supabase/watched-fetch";
import { firstZodErrorCode } from "@/lib/validators";
import { requireInventoryEditor } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";

function revalidateStockAffectedPaths(supplierId?: number) {
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard");
  if (supplierId) revalidatePath(`/dashboard/suppliers/${supplierId}`);
}

const purchaseItemSchema = z.object({
  medicineId: z.number().int(),
  batchNo: z.string().trim().min(1),
  expiryDate: z
    .string()
    .min(1)
    .refine((v) => v >= new Date().toISOString().slice(0, 10), {
      message: "expiredBatch",
    }),
  quantity: z.number().int().min(0),
  freeQuantity: z.number().int().min(0).default(0),
  mrp: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
  schemePercent: z.number().min(0).max(100).default(0),
  unitCost: z.number().min(0),
  gstPercent: z.number().min(0).max(100).default(0),
});

const purchaseSchema = z.object({
  supplierId: z.number().int(),
  invoiceNumber: z.string().trim().optional(),
  purchaseDate: z.string().min(1),
  items: z.array(purchaseItemSchema).min(1),
  // null/undefined = "paid in full" (the RPC defaults to the computed total).
  amountPaid: z.number().min(0).nullable().optional(),
  isGstInclusive: z.boolean().default(true),
  // How the amount paid was paid (cash comes out of the drawer in the cash book). Omitted = not recorded.
  paymentMode: z.enum(["cash", "upi", "bank", "other"]).optional(),
});

// Unlike purchaseItemSchema, this doesn't reject an expiry date already in
// the past — an existing line's batch may have legitimately expired in the
// time since the purchase was first recorded, and that shouldn't block
// editing an unrelated field (e.g. the invoice number).
const updatePurchaseItemSchema = z.object({
  medicineId: z.number().int(),
  batchNo: z.string().trim().min(1),
  expiryDate: z.string().min(1),
  quantity: z.number().int().min(0),
  freeQuantity: z.number().int().min(0).default(0),
  mrp: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
  schemePercent: z.number().min(0).max(100).default(0),
  unitCost: z.number().min(0),
  gstPercent: z.number().min(0).max(100).default(0),
});

const updatePurchaseSchema = z.object({
  purchaseId: z.number().int(),
  supplierId: z.number().int(),
  invoiceNumber: z.string().trim().optional(),
  purchaseDate: z.string().min(1),
  items: z.array(updatePurchaseItemSchema).min(1),
  amountPaid: z.number().min(0).nullable().optional(),
  isGstInclusive: z.boolean().default(true),
  paymentMode: z.enum(["cash", "upi", "bank", "other"]).optional(),
});

const updatePurchaseMetadataSchema = z.object({
  purchaseId: z.number().int(),
  supplierId: z.number().int(),
  invoiceNumber: z.string().trim().optional(),
  purchaseDate: z.string().min(1),
});

export type CreatePurchaseInput = z.infer<typeof purchaseSchema>;
export type UpdatePurchaseInput = z.infer<typeof updatePurchaseSchema>;
export type UpdatePurchaseMetadataInput = z.infer<typeof updatePurchaseMetadataSchema>;

export type CreatePurchaseResult = { error?: string; purchaseId?: number };
export type UpdatePurchaseResult = { error?: string; medicineName?: string };
export type DeletePurchaseResult = { error?: string; medicineName?: string };

// Saves how the purchase was paid. The payment_mode column arrives with migration 20261105120000; until it is applied
// this quietly does nothing, and the purchase itself is already saved either way.
async function savePaymentMode(supabase: Awaited<ReturnType<typeof createClient>>, storeId: number, purchaseId: number, mode: string | undefined) {
  if (!mode) return;
  try {
    await supabase.from("purchases").update({ payment_mode: mode }).eq("id", purchaseId).eq("store_id", storeId);
  } catch {
    // ignore
  }
}

export async function createPurchase(
  input: CreatePurchaseInput,
): Promise<CreatePurchaseResult> {
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { supplierId, invoiceNumber, purchaseDate, items, amountPaid, isGstInclusive, paymentMode } = parsed.data;

  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();

  const { data: purchaseId, error } = await supabase.rpc("create_purchase", {
    p_store_id: profile.store_id,
    p_supplier_id: supplierId,
    p_invoice_number: invoiceNumber || null,
    p_purchase_date: purchaseDate,
    p_items: items,
    p_amount_paid: amountPaid ?? null,
    p_is_gst_inclusive: isGstInclusive,
  });

  if (error) {
    if (error.message.includes("amount paid cannot exceed")) return { error: "amountPaidExceedsTotal" };
    reportUnmappedRpcError("create_purchase", error);
    return { error: "saveFailed" };
  }
  if (!purchaseId) return { error: "saveFailed" };

  await savePaymentMode(supabase, profile.store_id, purchaseId as number, paymentMode);

  // Stock arrived: close the shortbook requests for these medicines (best effort, never blocks the purchase).
  try {
    const medicineIds = [...new Set(items.filter((i) => i.quantity + i.freeQuantity > 0).map((i) => i.medicineId))];
    if (medicineIds.length > 0) {
      await supabase
        .from("shortbook_entries")
        .update({ status: "fulfilled", updated_at: new Date().toISOString() })
        .eq("store_id", profile.store_id)
        .in("status", ["open", "ordered"])
        .in("medicine_id", medicineIds);
      revalidatePath("/dashboard/orders");
    }
  } catch {
    // ignore: the purchase itself is already saved
  }

  revalidateStockAffectedPaths(supplierId);
  return { purchaseId: purchaseId as number };
}

export async function updatePurchase(
  input: UpdatePurchaseInput,
): Promise<UpdatePurchaseResult> {
  const parsed = updatePurchaseSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { purchaseId, supplierId, invoiceNumber, purchaseDate, items, amountPaid, isGstInclusive, paymentMode } = parsed.data;

  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();

  const { error } = await supabase.rpc("update_purchase", {
    p_purchase_id: purchaseId,
    p_store_id: profile.store_id,
    p_supplier_id: supplierId,
    p_invoice_number: invoiceNumber || null,
    p_purchase_date: purchaseDate,
    p_items: items,
    p_amount_paid: amountPaid ?? null,
    p_is_gst_inclusive: isGstInclusive,
  });

  if (error) {
    if (error.message.includes("stockAlreadySold:")) {
      const medicineName = error.message.split(":")[1];
      return { error: "stockAlreadySold", medicineName };
    }
    if (error.message.includes("amount paid cannot exceed")) return { error: "amountPaidExceedsTotal" };
    reportUnmappedRpcError("update_purchase", error);
    return { error: "saveFailed" };
  }

  await savePaymentMode(supabase, profile.store_id, purchaseId, paymentMode);

  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "purchase.updated",
    targetId: String(purchaseId),
    details: { supplierId, invoiceNumber: invoiceNumber || null, itemCount: items.length },
  });

  revalidateStockAffectedPaths(supplierId);
  return {};
}

// Fixes invoice_number/purchase_date/supplierId without touching items or
// stock — safe to call even when this purchase's stock has already partly
// sold, unlike updatePurchase (which always reverses stock first).
export async function updatePurchaseMetadata(
  input: UpdatePurchaseMetadataInput,
): Promise<UpdatePurchaseResult> {
  const parsed = updatePurchaseMetadataSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { purchaseId, supplierId, invoiceNumber, purchaseDate } = parsed.data;

  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();

  // Fetch the current supplier before the RPC runs, so both the old and new
  // supplier's detail pages (payable balance shown on each) get revalidated
  // if this edit actually moves the purchase to a different supplier.
  const { data: existingPurchase } = await supabase
    .from("purchases")
    .select("supplier_id")
    .eq("id", purchaseId)
    .single();

  const { error } = await supabase.rpc("update_purchase_metadata", {
    p_purchase_id: purchaseId,
    p_store_id: profile.store_id,
    p_supplier_id: supplierId,
    p_invoice_number: invoiceNumber || null,
    p_purchase_date: purchaseDate,
  });

  if (error) return { error: "saveFailed" };

  revalidateStockAffectedPaths(supplierId);
  if (existingPurchase?.supplier_id && Number(existingPurchase.supplier_id) !== supplierId) {
    revalidateStockAffectedPaths(Number(existingPurchase.supplier_id));
  }
  return {};
}

export async function deletePurchase(
  purchaseId: number,
): Promise<DeletePurchaseResult> {
  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();

  const { data: purchase } = await supabase
    .from("purchases")
    .select("supplier_id, invoice_number, purchase_date, total")
    .eq("id", purchaseId)
    .single();

  const { error } = await supabase.rpc("delete_purchase", {
    p_purchase_id: purchaseId,
    p_store_id: profile.store_id
  });

  if (error) {
    if (error.message.includes("stockAlreadySold:")) {
      const medicineName = error.message.split(":")[1];
      return { error: "stockAlreadySold", medicineName };
    }
    reportUnmappedRpcError("delete_purchase", error);
    return { error: "saveFailed" };
  }

  // purchase row no longer exists after this point — capture what it was
  // before deletion, since this is the only record that it ever happened.
  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "purchase.deleted",
    targetId: String(purchaseId),
    details: {
      supplierId: purchase?.supplier_id ?? null,
      invoiceNumber: purchase?.invoice_number ?? null,
      purchaseDate: purchase?.purchase_date ?? null,
      total: purchase?.total ?? null,
    },
  });

  revalidateStockAffectedPaths(purchase?.supplier_id);
  return {};
}
