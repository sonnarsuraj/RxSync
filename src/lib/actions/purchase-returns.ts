"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { reportUnmappedRpcError } from "@/lib/supabase/watched-fetch";
import { firstZodErrorCode } from "@/lib/validators";
import { requireInventoryEditor } from "@/lib/auth/get-profile";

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

  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();
  const { data: returnId, error } = await supabase.rpc("create_purchase_return", {
    p_store_id: profile.store_id,
    p_purchase_id: purchaseId,
    p_items: items.map((i) => ({ purchase_item_id: i.purchaseItemId, quantity: i.quantity })),
    p_reason: reason || null,
  });

  if (error) {
    if (error.message.includes("remain returnable")) return { error: "exceedsReturnable" };
    if (error.message.includes("insufficient stock")) return { error: "insufficientStock" };
    reportUnmappedRpcError("create_purchase_return", error);
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/purchases");
  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
  return { returnId: returnId as number };
}
