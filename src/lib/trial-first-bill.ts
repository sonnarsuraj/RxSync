import type { SupabaseClient } from "@supabase/supabase-js";
import { trialEndAfterFirstBill } from "@/lib/trial-clock";

export type TrialClockResult = { changed: boolean; newEnd?: string; reason?: string };

/**
 * Called after a bill is saved. If this store is on its free trial and this was its very FIRST bill, moves the trial end
 * to 14 days after that bill (never later than day 7 after signup; see trial-clock.ts). Safe to call after every bill:
 * a paying store, a later bill or a repeat call all return without touching anything, and the update only applies if the
 * end date is still what we read (so two bills at once cannot extend it twice). Never throws: a sale must not fail
 * because of the trial clock.
 *
 * `admin` must be a service-role client (store rows are not writable by store users).
 */
export async function startTrialClockOnFirstBill(admin: SupabaseClient, storeId: number, now: Date = new Date()): Promise<TrialClockResult> {
  try {
    const { data: store } = await admin.from("stores").select("subscription_status, trial_ends_at, created_at").eq("id", storeId).maybeSingle();
    if (!store || store.subscription_status !== "trial" || !store.trial_ends_at) return { changed: false, reason: "not on trial" };

    // Two rows at most: one means this is the store's first bill (and tells us exactly when it happened).
    const { data: bills } = await admin.from("sales").select("id, sale_date").eq("store_id", storeId).order("id").limit(2);
    if (!bills || bills.length !== 1) return { changed: false, reason: "not the first bill" };

    // The first bill's OWN time, not "now": calling this twice for the same bill then gives the same answer (no drift).
    const firstBillAt = new Date(bills[0].sale_date ?? now);
    const next = trialEndAfterFirstBill({ createdAt: new Date(store.created_at), firstBillAt, currentEnd: new Date(store.trial_ends_at) });
    if (!next) return { changed: false, reason: "no change needed" };

    const { data: updated, error } = await admin
      .from("stores")
      .update({ trial_ends_at: next.toISOString() })
      .eq("id", storeId)
      .eq("subscription_status", "trial")
      .eq("trial_ends_at", store.trial_ends_at)
      .select("id");
    if (error || !updated?.length) return { changed: false, reason: "lost the race or failed" };

    await admin.rpc("log_audit_event", {
      p_actor_id: null,
      p_store_id: storeId,
      p_action: "trial.clock_started_on_first_bill",
      p_target_id: String(storeId),
      p_details: { from: store.trial_ends_at, to: next.toISOString() },
      p_ip_address: "system",
    });
    return { changed: true, newEnd: next.toISOString() };
  } catch {
    return { changed: false, reason: "error" };
  }
}
