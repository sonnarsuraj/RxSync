"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { firstZodErrorCode } from "@/lib/validators";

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

export type CreatePurchaseInput = z.infer<typeof purchaseSchema>;

export type CreatePurchaseResult = { error?: string; purchaseId?: number };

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
          store_id: purchase.store_id,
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
      purchase_id: purchase.id,
      medicine_id: item.medicineId,
      batch_id: batchId,
      quantity: item.quantity,
      unit_cost: item.unitCost,
    });
    if (itemError) return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/inventory");
  return { purchaseId: purchase.id };
}
