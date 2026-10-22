"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";

export type NavBadges = { lowStock: number; outstanding: number; openOrders: number; chequesDue: number; promisesDue: number };

const ZERO: NavBadges = { lowStock: 0, outstanding: 0, openOrders: 0, chequesDue: 0, promisesDue: 0 };

/**
 * The two live numbers the sidebar shows next to Inventory ("6 Low") and Outstanding ("₹5,480"). Fetched by the nav
 * after it appears, never in the layout, so it can't slow down page navigation. Returns zeros on any failure: a missing
 * badge is better than a broken menu.
 */
export async function getNavBadges(): Promise<NavBadges> {
  try {
    const profile = await getCurrentProfile();
    if (!profile?.store_id) return ZERO;
    const supabase = await createClient();
    // India calendar day, so "due today" flips at local midnight, not UTC.
    const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 5.5 * 3600 * 1000 + 3 * 86400000).toISOString().slice(0, 10);
    const storeId = profile.store_id;
    const [low, owed, orders, cheques, promises] = await Promise.all([
      supabase.from("v_low_stock").select("*", { count: "exact", head: true }).eq("store_id", storeId),
      fetchAllRows((from, to) =>
        supabase.from("customers").select("credit_balance").eq("store_id", storeId).gt("credit_balance", 0).order("id").range(from, to),
      ),
      // Customer requests nobody has ordered yet.
      supabase.from("shortbook_entries").select("id", { count: "exact", head: true }).eq("store_id", storeId).eq("status", "open"),
      // Cheques due within 3 days (or already past) that are still not cleared, plus bounced ones.
      supabase
        .from("post_dated_cheques")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .or(`and(status.in.(pending,deposited),cheque_date.lte.${soon}),status.eq.bounced`),
      // Promises to pay that fall due today or are already late.
      supabase.from("customer_promises").select("id", { count: "exact", head: true }).eq("store_id", storeId).eq("status", "pending").lte("promised_on", today),
    ]);
    return {
      lowStock: low.count ?? 0,
      outstanding: Math.round(owed.data.reduce((s, c) => s + Number(c.credit_balance), 0)),
      openOrders: orders.count ?? 0,
      chequesDue: cheques.count ?? 0,
      promisesDue: promises.count ?? 0,
    };
  } catch {
    return ZERO;
  }
}
