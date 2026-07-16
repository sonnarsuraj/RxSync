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
        quantity: z.number().int().min(0),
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
export type CheckoutResult = { error?: string; saleId?: number };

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
    if (error.message.includes("stock")) return { error: "insufficientStock" };
    if (error.message.includes("discount cannot exceed")) return { error: "discountExceedsTotal" };
    if (error.message.includes("customer must be selected")) return { error: "customerRequiredForCredit" };
    return { error: "saleFailed" };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/reports");
  return { saleId: data as number };
}
