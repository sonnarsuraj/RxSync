import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export type Profile = {
  id: string;
  store_id: number | null;
  role: "platform_admin" | "owner" | "pharmacist" | "accountant" | "staff";
  full_name: string;
  phone: string | null;
  is_active: boolean;
};

export const getCurrentProfile = cache(async (skipImpersonation = false): Promise<Profile | null> => {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;

    const { data } = await supabase
      .from("profiles")
      .select("id, store_id, role, full_name, phone, is_active")
      .eq("id", user.id)
      .single();

    if (data?.role === "platform_admin" && !skipImpersonation) {
      const cookieStore = await cookies();
      const impersonated = cookieStore.get("impersonated_store_id")?.value;
      if (impersonated) {
        return {
          ...data,
          store_id: parseInt(impersonated, 10),
        };
      }
    }

    return data;
  } catch {
    return null;
  }
});

export function canEditInventory(role: Profile["role"]) {
  return role === "owner" || role === "pharmacist";
}

// Server Actions that mutate inventory/stock/purchases/returns must call
// this themselves — canEditInventory() alone only gates which buttons a
// page *renders*; it was never independently checked inside the actions,
// so a staff/accountant session could call them directly (devtools, a
// modified client bundle) despite the UI hiding the controls.
export async function requireInventoryEditor(): Promise<Profile | null> {
  const profile = await getCurrentProfile();
  if (!profile || !canEditInventory(profile.role)) return null;
  return profile;
}

// Expenses are financial record-keeping, not inventory — scoped to
// owner/accountant/platform_admin (the roles with financial
// responsibility in this app's model), distinct from canEditInventory.
export function canManageExpenses(role: Profile["role"]) {
  return role === "owner" || role === "accountant" || role === "platform_admin";
}

// Mirrors private.can_view_purchase_cost() in the database exactly (RX-006
// fix, 2026-09-22 migrations) — v_medicine_batches.purchase_price is
// already null at the DB layer for any other role, so this is purely for
// the app to know when to gate a whole cost/margin-derived page (Gross
// Profit) or swap a masked-cost cell's display from a misleading ₹0.00 to
// an explicit "hidden" indicator (Stock Valuation), not a second security
// boundary — the real one is the database grant.
export function canViewPurchaseCost(role: Profile["role"]) {
  return role === "owner" || role === "pharmacist" || role === "accountant" || role === "platform_admin";
}
