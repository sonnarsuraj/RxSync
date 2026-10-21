import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export type StoreSummary = {
  name: string;
  is_active: boolean;
  subscription_status: string;
  plan: string;
  /** '6m' | '12m' once a package has been recorded; null = no explicit package (full access). */
  plan_term: string | null;
  trial_ends_at: string | null;
  paid_until: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  store_id: number | null;
  role: "platform_admin" | "owner" | "pharmacist" | "accountant" | "staff";
  full_name: string;
  phone: string | null;
  is_active: boolean;
  /** The profile's own store, loaded in the same query. Undefined while impersonating (see getCurrentStore). */
  store?: StoreSummary | null;
};

const STORE_FIELDS = "name, is_active, subscription_status, plan, plan_term, trial_ends_at, paid_until, created_at";

// Performance: this runs on every server request (layout, header and page
// all call it, deduped per request by cache()), so it has to be cheap.
// - getClaims() verifies the session JWT locally (this project signs with
//   ES256; the public key is cached), where getUser() was a ~260 ms network
//   round trip to Supabase Auth on every single click.
// - The store row comes in the same query via the profiles→stores FK instead
//   of a separate sequential fetch in the layout and again in the header.
export const getCurrentProfile = cache(async (skipImpersonation = false): Promise<Profile | null> => {
  try {
    const supabase = await createClient();
    const { data: claimsData, error } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (error || !userId) return null;

    const { data: row } = await supabase
      .from("profiles")
      .select(`id, store_id, role, full_name, phone, is_active, stores(${STORE_FIELDS})`)
      .eq("id", userId)
      .single();
    if (!row) return null;

    const { stores, ...rest } = row as typeof row & { stores: StoreSummary | null };
    const data: Profile = { ...(rest as Omit<Profile, "store">), store: stores ?? null };

    if (data.role === "platform_admin" && !skipImpersonation) {
      const cookieStore = await cookies();
      const impersonated = cookieStore.get("impersonated_store_id")?.value;
      if (impersonated) {
        return {
          ...data,
          store_id: parseInt(impersonated, 10),
          store: undefined,
        };
      }
    }

    return data;
  } catch {
    return null;
  }
});

/**
 * The current store's billing/display fields — free when the profile query
 * already embedded it, one fetch (deduped per request) only while a platform
 * admin is impersonating another store.
 */
export const getCurrentStore = cache(async (): Promise<StoreSummary | null> => {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return null;
  if (profile.store) return profile.store;
  const supabase = await createClient();
  const { data } = await supabase.from("stores").select(STORE_FIELDS).eq("id", profile.store_id).maybeSingle();
  return (data as StoreSummary | null) ?? null;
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

// Who may bring a customer's old udhaar over as an opening balance (single or bulk import). Mirrors the role
// check inside public.set_customer_opening_balances(); staff can bill and take payments but not create balances.
// platform_admin is deliberately excluded: the database function resolves the store from the caller's OWN profile,
// which an impersonating admin does not have, so it would create customers and then fail every balance.
export function canSetOpeningBalance(role: Profile["role"]) {
  return role === "owner" || role === "pharmacist" || role === "accountant";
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
