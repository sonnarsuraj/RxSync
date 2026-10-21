"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";

export type NavBadges = { lowStock: number; outstanding: number };

/**
 * The two live numbers the sidebar shows next to Inventory ("6 Low") and Outstanding ("₹5,480"). Fetched by the nav
 * after it appears, never in the layout, so it can't slow down page navigation. Returns zeros on any failure: a missing
 * badge is better than a broken menu.
 */
export async function getNavBadges(): Promise<NavBadges> {
  try {
    const profile = await getCurrentProfile();
    if (!profile?.store_id) return { lowStock: 0, outstanding: 0 };
    const supabase = await createClient();
    const [low, owed] = await Promise.all([
      supabase.from("v_low_stock").select("*", { count: "exact", head: true }).eq("store_id", profile.store_id),
      fetchAllRows((from, to) =>
        supabase.from("customers").select("credit_balance").eq("store_id", profile.store_id).gt("credit_balance", 0).order("id").range(from, to),
      ),
    ]);
    return {
      lowStock: low.count ?? 0,
      outstanding: Math.round(owed.data.reduce((s, c) => s + Number(c.credit_balance), 0)),
    };
  } catch {
    return { lowStock: 0, outstanding: 0 };
  }
}
