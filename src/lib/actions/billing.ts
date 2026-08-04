"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const checkoutSchema = z.object({
  storeId: z.number().int(),
  customerId: z.number().int().nullable(),
  items: z
    .array(
      z.object({
        medicineId: z.number().int(),
        batchId: z.number().int(),
        quantity: z.number().int().min(1),
        freeQuantity: z.number().int().min(0).default(0),
        mrp: z.number().min(0).default(0),
        discountPercent: z.number().min(0).max(100).default(0),
      }),
    )
    .min(1),
  discountAmount: z.number().min(0),
  paymentMode: z.enum(["cash", "card", "upi", "credit"]),
  amountPaid: z.number().min(0),
  prescriptionNote: z.string().trim().optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CheckoutResult = { error?: string; saleId?: number; actualTotal?: number };

export async function checkout(input: CheckoutInput): Promise<CheckoutResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidInput" };
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_sale", {
    p_store_id: d.storeId,
    p_items: d.items.map((i) => ({
      medicine_id: i.medicineId,
      batch_id: i.batchId,
      quantity: i.quantity,
      free_quantity: i.freeQuantity,
      mrp: i.mrp,
      discount_percent: i.discountPercent,
    })),
    p_customer_id: d.customerId,
    p_discount_amount: d.discountAmount,
    p_payment_mode: d.paymentMode,
    p_amount_paid: d.amountPaid,
    p_prescription_note: d.prescriptionNote || null,
  });

  if (error) {
    if (error.message.includes("has expired")) return { error: "expiredBatch" };
    if (error.message.includes("exceeds MRP")) return { error: "mrpExceeded" };
    if (error.message.includes("prescription note is required")) return { error: "prescriptionRequiredServer" };
    if (error.message.includes("credit limit")) return { error: "creditLimitExceeded" };
    if (error.message.includes("quantity must be positive")) return { error: "invalidQuantity" };
    if (error.message.includes("discount percent must be between")) return { error: "invalidDiscount" };
    if (error.message.includes("stock")) return { error: "insufficientStock" };
    if (error.message.includes("discount cannot exceed")) return { error: "discountExceedsTotal" };
    if (error.message.includes("customer must be selected")) return { error: "customerRequiredForCredit" };
    return { error: "saleFailed" };
  }

  const saleId = data as number;
  const { data: saleRow } = await supabase.from("sales").select("total").eq("id", saleId).single();

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/reports");
  return { saleId, actualTotal: saleRow?.total };
}
