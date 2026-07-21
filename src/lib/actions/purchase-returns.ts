"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { firstZodErrorCode } from "@/lib/validators";

const purchaseReturnSchema = z.object({
  purchaseId: z.number().int(),
  items: z
    .array(
      z.object({
        purchaseItemId: z.number().int(),
        quantity: z.number().int().min(1),
      }),
    )
    .min(1),
  reason: z.string().trim().optional(),
});

export type CreatePurchaseReturnInput = z.infer<typeof purchaseReturnSchema>;
export type CreatePurchaseReturnResult = { error?: string; returnId?: number };

export async function createPurchaseReturn(
  input: CreatePurchaseReturnInput,
): Promise<CreatePurchaseReturnResult> {
  const parsed = purchaseReturnSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { purchaseId, items, reason } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated" };

  const { data: profile } = await supabase.from("profiles").select("store_id").eq("id", user.id).single();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const { data: returnId, error } = await supabase.rpc("create_purchase_return", {
    p_store_id: profile.store_id,
    p_purchase_id: purchaseId,
    p_items: items.map((i) => ({ purchase_item_id: i.purchaseItemId, quantity: i.quantity })),
    p_reason: reason || null,
  });

  if (error) {
    if (error.message.includes("remain returnable")) return { error: "exceedsReturnable" };
    if (error.message.includes("insufficient stock")) return { error: "insufficientStock" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
  return { returnId: returnId as number };
}
