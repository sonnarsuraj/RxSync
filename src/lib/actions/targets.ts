"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { isMonthKey, monthStartKey, parseTargetAmount } from "@/lib/targets";

export type TargetResult = { success: true } | { success: false; error: "notAuthenticated" | "forbidden" | "invalidInput" | "failed" };

const schema = z.object({ amount: z.string().max(30), month: z.string().optional() });

/** Sets (or replaces) the sales target for a month; defaults to the current month. Owner / accountant only (also enforced by RLS). */
export async function setMonthlyTarget(input: { amount: string; month?: string }): Promise<TargetResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalidInput" };
  const amount = parseTargetAmount(parsed.data.amount);
  const month = parsed.data.month ?? monthStartKey();
  if (amount === null || !isMonthKey(month)) return { success: false, error: "invalidInput" };

  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { success: false, error: "notAuthenticated" };
  if (profile.role !== "owner" && profile.role !== "accountant") return { success: false, error: "forbidden" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("store_targets")
    .upsert(
      { store_id: profile.store_id, month, target_amount: amount, created_by: profile.id, updated_at: new Date().toISOString() },
      { onConflict: "store_id,month" },
    );
  if (error) return { success: false, error: "failed" };
  revalidatePath("/dashboard/digest");
  revalidatePath("/dashboard");
  return { success: true };
}
