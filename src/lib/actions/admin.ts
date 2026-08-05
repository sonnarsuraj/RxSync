"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";

export async function impersonateStore(storeId: number) {
  const profile = await getCurrentProfile(true); // pass true to skip impersonation check

  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const cookieStore = await cookies();
  cookieStore.set("impersonated_store_id", storeId.toString(), {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 2, // 2 hours
  });

  redirect("/dashboard");
}

export async function exitImpersonation() {
  const cookieStore = await cookies();
  cookieStore.delete("impersonated_store_id");
  redirect("/admin/stores");
}

export async function getStoreUsageMetrics(storeId: string) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }
  
  const supabase = await createClient();
  
  // 1. Sales in last 7 days
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  
  const { count: salesCount } = await supabase
    .from("sales")
    .select("id", { count: "exact", head: true })
    .eq("store_id", storeId)
    .gte("sale_date", sevenDaysAgo.toISOString());
    
  // 2. Total medicines
  const { count: medicinesCount } = await supabase
    .from("medicines")
    .select("id", { count: "exact", head: true })
    .eq("store_id", storeId);
    
  // 3. Last login of owner (we can just check last_sign_in_at if available, or just mock it since profiles doesn't track logins currently without auth table)
  // For now, let's fetch total customers
  const { count: customersCount } = await supabase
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
    .update({ plan })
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
