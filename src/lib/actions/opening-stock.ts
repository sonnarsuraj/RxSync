"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireInventoryEditor, canViewPurchaseCost } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { todayIST } from "@/lib/cash-book";
import { cleanOpeningRow, openingBatchNo, OPENING_STOCK_MAX_ROWS, type CleanRow, type RowProblem } from "@/lib/opening-stock";

export type OpeningStockResult = {
  error?: "forbidden" | "invalidInput" | "saveFailed";
  /** Medicines that now have stock. */
  added: number;
  /** Already had stock (or were saved a moment ago), left alone so nothing is counted twice. */
  alreadyStocked: number;
  /** Rows that were refused, with the reason, so the sheet can point at them. */
  problems: { medicineId: number; problem: RowProblem | "saveFailed" }[];
};

const inputSchema = z.object({
  rows: z
    .array(
      z.object({
        medicineId: z.number().int().positive(),
        quantity: z.number(),
        mrp: z.number(),
        cost: z.number().optional(),
        expiry: z.string().max(10).optional(),
      }),
    )
    .min(1)
    .max(OPENING_STOCK_MAX_ROWS),
  defaultExpiry: z.string().max(10).optional(),
});

const empty = (error?: OpeningStockResult["error"]): OpeningStockResult => ({ error, added: 0, alreadyStocked: 0, problems: [] });

/**
 * Gives the listed medicines their first stock (one batch each). Safe to press twice: a medicine that already has stock
 * is skipped, never topped up. Every row is checked again here (the browser is not trusted) and the stock function itself
 * confirms the medicine belongs to the caller's store.
 */
export async function addOpeningStock(input: z.input<typeof inputSchema>): Promise<OpeningStockResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return empty("invalidInput");
  const profile = await requireInventoryEditor();
  if (!profile?.store_id) return empty("forbidden");
  const storeId = profile.store_id;
  const canSetCost = canViewPurchaseCost(profile.role);
  const today = todayIST();

  const result = empty();
  const clean: CleanRow[] = [];
  const seen = new Set<number>();
  for (const row of parsed.data.rows) {
    if (seen.has(row.medicineId)) continue; // the same medicine twice in one request: first one wins
    seen.add(row.medicineId);
    const checked = cleanOpeningRow(row, parsed.data.defaultExpiry, today, canSetCost);
    if (checked.ok) clean.push(checked.row);
    else result.problems.push({ medicineId: row.medicineId, problem: checked.problem });
  }
  if (clean.length === 0) return result;

  const supabase = await createClient();
  const ids = clean.map((r) => r.medicineId);
  const { data: stocked, error: stockedError } = await supabase
    .from("medicine_batches")
    .select("medicine_id, quantity_on_hand")
    .eq("store_id", storeId)
    .gt("quantity_on_hand", 0)
    .in("medicine_id", ids);
  if (stockedError) return empty("saveFailed");
  const alreadyHave = new Set((stocked ?? []).map((b) => Number(b.medicine_id)));

  const todo = clean.filter((r) => {
    if (alreadyHave.has(r.medicineId)) {
      result.alreadyStocked++;
      return false;
    }
    return true;
  });

  const batchNo = openingBatchNo(today);
  // A few at a time: independent medicines, so no shared state, but not hundreds of calls at once.
  for (let i = 0; i < todo.length; i += 10) {
    await Promise.all(
      todo.slice(i, i + 10).map(async (r) => {
        const { error } = await supabase.rpc("adjust_stock", {
          p_store_id: storeId,
          p_medicine_id: r.medicineId,
          p_quantity_delta: r.quantity,
          p_reason: "opening_stock",
          p_batch_id: null,
          p_note: "Opening stock sheet",
          p_batch_no: batchNo,
          p_expiry_date: r.expiryDate,
          p_mrp: r.mrp,
          p_purchase_price: r.cost,
        });
        if (error) result.problems.push({ medicineId: r.medicineId, problem: "saveFailed" });
        else result.added++;
      }),
    );
  }

  if (result.added > 0) {
    await logAuditEvent({
      actorId: profile.id,
      storeId,
      action: "inventory.opening_stock",
      targetId: null,
      details: { medicines: result.added },
    });
    revalidatePath("/dashboard/inventory");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/billing");
  }
  return result;
}
