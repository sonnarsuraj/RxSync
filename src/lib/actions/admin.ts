"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent } from "@/lib/audit";

const IMPERSONATION_DURATION_SECONDS = 60 * 30; // 30 minutes — kept short since this
// grants a platform admin full access to a real store's live data; the expiry cookie
// below is set with the exact same maxAge so both cookies always expire together.

export async function impersonateStore(storeId: number, reason: string) {
  const profile = await getCurrentProfile(true); // pass true to skip impersonation check

  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  // Support access to a customer's live data always needs a stated reason —
  // it's written to this store's audit log, which the owner can read.
  const trimmedReason = (reason ?? "").trim().slice(0, 200);
  if (trimmedReason.length < 3) {
    return { error: "Please give a reason (min 3 characters)." };
  }

  const cookieStore = await cookies();
  const expiresAt = new Date(Date.now() + IMPERSONATION_DURATION_SECONDS * 1000).toISOString();
  const cookieOptions = {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: IMPERSONATION_DURATION_SECONDS,
  };
  cookieStore.set("impersonated_store_id", storeId.toString(), cookieOptions);
  // Separate cookie purely so the dashboard shell can show a live countdown — the
  // actual security boundary is the maxAge above expiring the real cookie.
  cookieStore.set("impersonated_store_expires_at", expiresAt, cookieOptions);

  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "admin.impersonate_store_start",
    targetId: String(storeId),
    details: { reason: trimmedReason, minutes: IMPERSONATION_DURATION_SECONDS / 60 },
  });

  redirect("/dashboard");
}

export async function exitImpersonation() {
  const profile = await getCurrentProfile(true);
  const cookieStore = await cookies();
  const impersonatedStoreId = cookieStore.get("impersonated_store_id")?.value;
  cookieStore.delete("impersonated_store_id");
  cookieStore.delete("impersonated_store_expires_at");

  if (profile && impersonatedStoreId) {
    await logAuditEvent({
      actorId: profile.id,
      storeId: Number(impersonatedStoreId),
      action: "admin.impersonate_store_end",
      targetId: impersonatedStoreId,
    });
  }

  redirect("/admin/stores");
}

export async function getStoreUsageMetrics(storeId: string) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();

  // 1. Sales in last 7 days
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const { count: salesCount } = await admin
    .from("sales")
    .select("id", { count: "exact", head: true })
    .eq("store_id", storeId)
    .gte("sale_date", sevenDaysAgo.toISOString());

  // 2. Total medicines
  const { count: medicinesCount } = await admin
    .from("medicines")
    .select("id", { count: "exact", head: true })
    .eq("store_id", storeId);

  // 3. Total customers
  const { count: customersCount } = await admin
    .from("customers")
    .select("id", { count: "exact", head: true })
    .eq("store_id", storeId);

  return {
    salesLast7Days: salesCount || 0,
    totalMedicines: medicinesCount || 0,
    totalCustomers: customersCount || 0,
  };
}

export async function bulkUpdatePlan(storeIds: string[], plan: string) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("stores")
    // Free has no package: clear it so a later move back to Pro doesn't silently revive an old 6-month restriction.
    .update(plan === "free" ? { plan, plan_term: null } : { plan })
    .in("id", storeIds);

  if (error) {
    throw new Error(error.message);
  }
}

export async function bulkUpdateStatus(storeIds: string[], isActive: boolean) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("stores")
    .update({
      is_active: isActive,
      subscription_status: isActive ? "active" : "suspended"
    })
    .in("id", storeIds);

  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Extends by `days` from whichever is later: the store's current
 * `trial_ends_at` (if it's still running) or today (if the trial already
 * lapsed, or the store never had one) — extending an already-expired trial
 * should grant `days` usable days starting now, not silently leave it
 * expired by adding onto a stale past date. Doesn't touch `is_active`: a
 * store suspended for an unrelated reason shouldn't be silently
 * un-suspended just because its trial was extended.
 */
export async function extendTrial(storeId: string, days: number) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }
  if (!Number.isFinite(days) || days <= 0) {
    throw new Error("Enter a positive number of days.");
  }

  const supabase = await createClient();
  const { data: store, error: fetchError } = await supabase
    .from("stores")
    .select("trial_ends_at")
    .eq("id", storeId)
    .single();

  if (fetchError || !store) {
    throw new Error(fetchError?.message ?? "Store not found.");
  }

  const now = new Date();
  const currentExpiry = store.trial_ends_at ? new Date(store.trial_ends_at) : null;
  const base = currentExpiry && currentExpiry > now ? currentExpiry : now;
  const newExpiry = new Date(base);
  newExpiry.setDate(newExpiry.getDate() + days);

  const { error } = await supabase
    .from("stores")
    .update({ trial_ends_at: newExpiry.toISOString(), subscription_status: "trial" })
    .eq("id", storeId);

  if (error) {
    throw new Error(error.message);
  }

  return { newTrialEndsAt: newExpiry.toISOString() };
}
