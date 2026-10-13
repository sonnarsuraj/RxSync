"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";

// Admin billing & store lifecycle. Every write goes through a SECURITY
// DEFINER RPC (migration 20261001173334) that re-checks platform-admin
// itself and writes the audit log — the check here just fails fast.

export type AdminActionResult = { error?: string; id?: number };

async function requireAdmin() {
  const profile = await getCurrentProfile(true);
  return profile?.role === "platform_admin" ? profile : null;
}

function revalidateAdmin() {
  revalidatePath("/admin", "layout");
}

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const paymentSchema = z
  .object({
    storeId: z.number().int(),
    amount: z.number().positive().max(10_000_000),
    method: z.enum(["upi", "bank_transfer", "cash", "cheque", "gateway", "other"]),
    paidOn: dateStr,
    periodStart: dateStr,
    periodEnd: dateStr,
    planTerm: z.enum(["6m", "12m"]).optional(),
    // GST rate INCLUDED in `amount` (0 = no breakdown on the receipt).
    gstPercent: z.number().min(0).max(40).default(0),
    reference: z.string().trim().max(120).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((d) => d.periodEnd >= d.periodStart, { message: "periodInvalid" });

export async function recordSubscriptionPayment(input: z.infer<typeof paymentSchema>): Promise<AdminActionResult> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message === "periodInvalid" ? "Period end is before period start." : "Please check the values entered." };
  }
  const d = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_subscription_payment", {
    p_store_id: d.storeId,
    p_amount: d.amount,
    p_method: d.method,
    p_paid_on: d.paidOn,
    p_period_start: d.periodStart,
    p_period_end: d.periodEnd,
    p_reference: d.reference || null,
    p_note: d.note || null,
    p_plan_term: d.planTerm ?? null,
    p_gst_percent: d.gstPercent,
  });
  if (error) return { error: "Could not record the payment. Please try again." };

  revalidateAdmin();
  return { id: data as number };
}

export async function voidSubscriptionPayment(paymentId: number, reason: string): Promise<AdminActionResult> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  if (!reason.trim()) return { error: "A reason is required." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_subscription_payment", { p_payment_id: paymentId, p_reason: reason.trim() });
  if (error) return { error: error.message.includes("already voided") ? "This payment is already void." : "Could not void the payment." };

  revalidateAdmin();
  return {};
}

// Typed-name confirmation is checked here too, not only in the dialog, so a
// stray click on a cached/stale UI can never act on the wrong store.
async function storeNameMatches(storeId: number, confirmName: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("stores").select("name").eq("id", storeId).maybeSingle();
  return !!data && data.name.trim() === confirmName.trim();
}

export async function closeStore(storeId: number, reason: string, confirmName: string): Promise<AdminActionResult> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  if (!reason.trim()) return { error: "A reason is required." };
  if (!(await storeNameMatches(storeId, confirmName))) return { error: "Store name doesn't match." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_close_store", { p_store_id: storeId, p_reason: reason.trim() });
  if (error) return { error: "Could not close the store." };

  revalidateAdmin();
  return {};
}

export async function reopenStore(storeId: number): Promise<AdminActionResult> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_reopen_store", { p_store_id: storeId });
  if (error) return { error: "Could not reopen the store." };
  revalidateAdmin();
  return {};
}

export async function deleteStorePermanently(storeId: number, confirmName: string): Promise<AdminActionResult> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };

  const supabase = await createClient();
  const { data: userIds, error } = await supabase.rpc("admin_delete_store", {
    p_store_id: storeId,
    p_confirm_name: confirmName,
  });
  if (error) {
    if (error.message.includes("does not match")) return { error: "Store name doesn't match." };
    if (error.message.includes("30 days")) return { error: "Close the store first. Deletion unlocks 30 days after closing." };
    return { error: "Could not delete the store." };
  }

  // Store data is gone; now remove its logins (Admin API only). A failure
  // here leaves an orphan login with no profile, which can't reach any data.
  const admin = createAdminClient();
  const failed: string[] = [];
  for (const id of (userIds as string[] | null) ?? []) {
    const { error: delError } = await admin.auth.admin.deleteUser(id);
    if (delError) failed.push(id);
  }

  revalidateAdmin();
  return failed.length ? { error: `Store deleted, but ${failed.length} login(s) could not be removed.` } : {};
}

const prioritySchema = z.enum(["low", "normal", "high", "urgent"]);

export async function updateFeedbackPriority(feedbackId: number, priority: string): Promise<AdminActionResult> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const parsed = prioritySchema.safeParse(priority);
  if (!parsed.success) return { error: "Invalid priority." };

  const admin = createAdminClient();
  const { error } = await admin.from("feedback").update({ priority: parsed.data }).eq("id", feedbackId);
  if (error) return { error: "Could not update priority." };
  revalidatePath("/admin/feedback");
  return {};
}
