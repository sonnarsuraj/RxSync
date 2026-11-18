"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { reportUnmappedRpcError } from "@/lib/supabase/watched-fetch";
import { firstZodErrorCode } from "@/lib/validators";
import { requireInventoryEditor } from "@/lib/auth/get-profile";

const REASONS = [
  "opening_stock",
  "damaged",
  "expired",
  "lost",
  "found",
  "correction",
  "other",
] as const;

const adjustStockSchema = z
  .object({
    medicineId: z.number().int(),
    batchId: z.number().int().nullable(),
    quantityDelta: z.number().int().min(-100000).max(100000).refine((v) => v !== 0, "quantityRequired"),
    reason: z.enum(REASONS),
    note: z.string().trim().optional(),
    batchNo: z.string().trim().optional(),
    expiryDate: z.string().optional(),
    // Bounds match medicine_batches' numeric(10,2) columns — an unbounded value
    // (e.g. a stray Infinity/huge number) would otherwise fail as an opaque
    // "numeric field overflow" from the RPC instead of a clear validation error.
    mrp: z.number().min(0).max(99999999.99).default(0),
    purchasePrice: z.number().min(0).max(99999999.99).default(0),
  })
  .refine((v) => v.batchId !== null || (v.batchNo && v.expiryDate), {
    message: "newBatchDetailsRequired",
    path: ["batchNo"],
  });

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type AdjustStockResult = { error?: string; adjustmentId?: number };

export async function adjustStock(input: AdjustStockInput): Promise<AdjustStockResult> {
  const parsed = adjustStockSchema.safeParse(input);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error) };
  const d = parsed.data;

  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return { error: "notAuthorized" };

  const supabase = await createClient();
  const { data: adjustmentId, error } = await supabase.rpc("adjust_stock", {
    p_store_id: profile.store_id,
    p_medicine_id: d.medicineId,
    p_quantity_delta: d.quantityDelta,
    p_reason: d.reason,
    p_batch_id: d.batchId,
    p_note: d.note || null,
    p_batch_no: d.batchNo || null,
    p_expiry_date: d.expiryDate || null,
    p_mrp: d.mrp,
    p_purchase_price: d.purchasePrice,
  });

  if (error) {
    if (error.message.includes("insufficient stock")) return { error: "insufficientStock" };
    reportUnmappedRpcError("adjust_stock", error);
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard/inventory");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard");
  return { adjustmentId: adjustmentId as number };
}
