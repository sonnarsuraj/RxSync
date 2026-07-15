"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { firstZodErrorCode } from "@/lib/validators";

function revalidateStockAffectedPaths() {
  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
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
  quantity: z.number().int().min(1),
  unitCost: z.number().min(0),
});

const purchaseSchema = z.object({
  supplierId: z.number().int(),
  invoiceNumber: z.string().trim().optional(),
  purchaseDate: z.string().min(1),
  items: z.array(purchaseItemSchema).min(1),
});

// Unlike purchaseItemSchema, this doesn't reject an expiry date already in
// the past — an existing line's batch may have legitimately expired in the
// time since the purchase was first recorded, and that shouldn't block
// editing an unrelated field (e.g. the invoice number).
const updatePurchaseItemSchema = z.object({
  medicineId: z.number().int(),
  batchNo: z.string().trim().min(1),
  expiryDate: z.string().min(1),
  quantity: z.number().int().min(1),
  unitCost: z.number().min(0),
});

const updatePurchaseSchema = z.object({
  purchaseId: z.number().int(),
  supplierId: z.number().int(),
  invoiceNumber: z.string().trim().optional(),
  purchaseDate: z.string().min(1),
  items: z.array(updatePurchaseItemSchema).min(1),
});

export type CreatePurchaseInput = z.infer<typeof purchaseSchema>;
export type UpdatePurchaseInput = z.infer<typeof updatePurchaseSchema>;

export type CreatePurchaseResult = { error?: string; purchaseId?: number };
export type UpdatePurchaseResult = { error?: string; medicineName?: string };
export type DeletePurchaseResult = { error?: string; medicineName?: string };

type PurchaseItemToApply = {
  medicineId: number;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  unitCost: number;
};

async function applyPurchaseItems(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  storeId: number,
  purchaseId: number,
  items: PurchaseItemToApply[],
): Promise<{ error?: string }> {
  for (const item of items) {
    const { data: existingBatch } = await supabase
      .from("medicine_batches")
      .select("id, quantity_on_hand")
      .eq("medicine_id", item.medicineId)
      .eq("batch_no", item.batchNo)
      .maybeSingle();

    let batchId: number;

    if (existingBatch) {
      const { error: updateError } = await supabase
        .from("medicine_batches")
        .update({
          quantity_on_hand: existingBatch.quantity_on_hand + item.quantity,
          purchase_price: item.unitCost,
          expiry_date: item.expiryDate,
        })
        .eq("id", existingBatch.id);
      if (updateError) return { error: "saveFailed" };
      batchId = existingBatch.id;
    } else {
      const { data: newBatch, error: insertError } = await supabase
        .from("medicine_batches")
        .insert({
          store_id: storeId,
          medicine_id: item.medicineId,
          batch_no: item.batchNo,
          expiry_date: item.expiryDate,
          quantity_on_hand: item.quantity,
          purchase_price: item.unitCost,
        })
        .select("id")
        .single();
      if (insertError || !newBatch) return { error: "saveFailed" };
      batchId = newBatch.id;
    }

    const { error: itemError } = await supabase.from("purchase_items").insert({
      purchase_id: purchaseId,
      medicine_id: item.medicineId,
      batch_id: batchId,
      quantity: item.quantity,
      unit_cost: item.unitCost,
    });
    if (itemError) return { error: "saveFailed" };
  }

  return {};
}

export async function createPurchase(
  input: CreatePurchaseInput,
): Promise<CreatePurchaseResult> {
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { supplierId, invoiceNumber, purchaseDate, items } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated" };

  const total = items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);

  const { data: purchase, error: purchaseError } = await supabase
    .from("purchases")
    .insert({
      supplier_id: supplierId,
      invoice_number: invoiceNumber || null,
      purchase_date: purchaseDate,
      total,
      user_id: user.id,
    })
    .select("id, store_id")
    .single();

  if (purchaseError || !purchase) return { error: "saveFailed" };

  const applyResult = await applyPurchaseItems(supabase, purchase.store_id, purchase.id, items);
  if (applyResult.error) return applyResult;

  revalidateStockAffectedPaths();
  return { purchaseId: purchase.id };
}

/**
 * Reverses the stock impact of an existing purchase's line items — used by
 * both editPurchase (reverse-then-reapply) and deletePurchase. Refuses to
 * touch anything if any line's batch no longer has enough stock to reverse
 * (i.e. some of it has already been sold), returning the offending
 * medicine's name so the caller can show a specific, actionable message.
 */
async function reversePurchaseStock(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  purchaseId: number,
): Promise<{ error?: string; medicineName?: string }> {
  const { data: existingItems, error: itemsError } = await supabase
    .from("purchase_items")
    .select(
      "id, batch_id, quantity, medicines(name), medicine_batches(quantity_on_hand)",
    )
    .eq("purchase_id", purchaseId);

  if (itemsError) return { error: "saveFailed" };

  type ExistingItem = {
    id: number;
    batch_id: number | null;
    quantity: number;
    medicines: { name: string } | null;
    medicine_batches: { quantity_on_hand: number } | null;
  };
  const rows = (existingItems ?? []) as unknown as ExistingItem[];

  for (const row of rows) {
    if (row.batch_id === null || !row.medicine_batches) continue;
    if (row.medicine_batches.quantity_on_hand < row.quantity) {
      return { error: "stockAlreadySold", medicineName: row.medicines?.name };
    }
  }

  for (const row of rows) {
    if (row.batch_id === null) continue;
    const currentQty = row.medicine_batches?.quantity_on_hand ?? 0;
    const { error: decrementError } = await supabase
      .from("medicine_batches")
      .update({ quantity_on_hand: currentQty - row.quantity })
      .eq("id", row.batch_id);
    if (decrementError) return { error: "saveFailed" };
  }

  return {};
}

export async function updatePurchase(
  input: UpdatePurchaseInput,
): Promise<UpdatePurchaseResult> {
  const parsed = updatePurchaseSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { purchaseId, supplierId, invoiceNumber, purchaseDate, items } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated" };

  const { data: purchase } = await supabase
    .from("purchases")
    .select("id, store_id")
    .eq("id", purchaseId)
    .maybeSingle();
  if (!purchase) return { error: "notFound" };

  const reversal = await reversePurchaseStock(supabase, purchaseId);
  if (reversal.error) return reversal;

  const { error: deleteItemsError } = await supabase
    .from("purchase_items")
    .delete()
    .eq("purchase_id", purchaseId);
  if (deleteItemsError) return { error: "saveFailed" };

  const applyResult = await applyPurchaseItems(supabase, purchase.store_id, purchaseId, items);
  if (applyResult.error) return applyResult;

  const total = items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
  const { error: updateError } = await supabase
    .from("purchases")
    .update({
      supplier_id: supplierId,
      invoice_number: invoiceNumber || null,
      purchase_date: purchaseDate,
      total,
    })
    .eq("id", purchaseId);
  if (updateError) return { error: "saveFailed" };

  revalidateStockAffectedPaths();
  return {};
}

export async function deletePurchase(purchaseId: number): Promise<DeletePurchaseResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated" };

  const { data: purchase } = await supabase
    .from("purchases")
    .select("id")
    .eq("id", purchaseId)
    .maybeSingle();
  if (!purchase) return { error: "notFound" };

  const reversal = await reversePurchaseStock(supabase, purchaseId);
  if (reversal.error) return reversal;

  // purchase_items cascade-deletes with the purchase row.
  const { error: deleteError } = await supabase
    .from("purchases")
    .delete()
    .eq("id", purchaseId);
  if (deleteError) return { error: "saveFailed" };

  revalidateStockAffectedPaths();
  return {};
}
