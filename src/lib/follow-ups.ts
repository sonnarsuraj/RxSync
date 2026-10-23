import type { SupabaseClient } from "@supabase/supabase-js";

export type FollowUps = { cheques: number; promises: number; licences: number };
export const NO_FOLLOW_UPS: FollowUps = { cheques: 0, promises: 0, licences: 0 };

const istDay = (offsetDays = 0) => new Date(Date.now() + 5.5 * 3600 * 1000 + offsetDays * 86400000).toISOString().slice(0, 10);

/**
 * Small counts of "someone needs a nudge" items for the dashboard strip: cheques due within 3 days (or bounced),
 * customer promises due today or late, and licences expiring within 30 days. Cheap head counts; any failure is a zero.
 */
export async function loadFollowUps(supabase: SupabaseClient, storeId: number): Promise<FollowUps> {
  try {
    const [cheques, promises, licences] = await Promise.all([
      supabase
        .from("post_dated_cheques")
        .select("id", { count: "exact", head: true })
        .eq("store_id", storeId)
        .or(`and(status.in.(pending,deposited),cheque_date.lte.${istDay(3)}),status.eq.bounced`),
      supabase.from("customer_promises").select("id", { count: "exact", head: true }).eq("store_id", storeId).eq("status", "pending").lte("promised_on", istDay()),
      supabase.from("store_licences").select("id", { count: "exact", head: true }).eq("store_id", storeId).lte("expires_on", istDay(30)),
    ]);
    return { cheques: cheques.count ?? 0, promises: promises.count ?? 0, licences: licences.count ?? 0 };
  } catch {
    return NO_FOLLOW_UPS;
  }
}
