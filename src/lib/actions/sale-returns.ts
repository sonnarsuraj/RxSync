"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { firstZodErrorCode } from "@/lib/validators";

const saleReturnSchema = z.object({
  saleId: z.number().int(),
  items: z
    .array(
      z.object({
        saleItemId: z.number().int(),
        quantity: z.number().int().min(1).max(100000),
      }),
    )
    .min(1)
    .max(500)
    // One entry per line; create_sale_return does enforce the cumulative
    // limit, but a duplicated line is never a legitimate request.
    .refine((items) => new Set(items.map((i) => i.saleItemId)).size === items.length),
  reason: z.string().trim().max(300).optional(),
});

export type CreateSaleReturnInput = z.infer<typeof saleReturnSchema>;
export type CreateSaleReturnResult = { error?: string; returnId?: number };

export async function createSaleReturn(
  input: CreateSaleReturnInput,
): Promise<CreateSaleReturnResult> {
  const parsed = saleReturnSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const { saleId, items, reason } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated" };

  const { data: profile } = await supabase.from("profiles").select("store_id").eq("id", user.id).single();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const { data: returnId, error } = await supabase.rpc("create_sale_return", {
    p_store_id: profile.store_id,
    p_sale_id: saleId,
    p_items: items.map((i) => ({ sale_item_id: i.saleItemId, quantity: i.quantity })),
    p_reason: reason || null,
  });

  if (error) {
    if (error.message.includes("remain returnable")) return { error: "exceedsReturnable" };
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/sales");
  revalidatePath(`/dashboard/sales/${saleId}/invoice`);
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
  return { returnId: returnId as number };
}
