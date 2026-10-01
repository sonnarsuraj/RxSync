"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { sendSummaryNow } from "@/lib/daily-summary/service";

// Owner-side Email Reports settings. The write goes through the
// update_my_email_settings RPC, which re-checks the owner role itself.

const settingsSchema = z.object({
  enabled: z.boolean(),
  extraRecipients: z.array(z.string().trim().toLowerCase().email().max(254)).max(3),
  language: z.enum(["en", "hi", "mr"]),
});

export async function updateMyEmailSettings(input: z.infer<typeof settingsSchema>): Promise<{ error?: string }> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { error: "invalidEmail" };
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "owner") return { error: "notOwner" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_email_settings", {
    p_enabled: parsed.data.enabled,
    p_extra_recipients: [...new Set(parsed.data.extraRecipients)],
    p_language: parsed.data.language,
  });
  if (error) return { error: "saveFailed" };
  revalidatePath("/dashboard/settings");
  return {};
}

const SAMPLES_PER_DAY = 3;

// Sends a sample of the report to everyone on the saved list (the owner plus
// any extra addresses), so an owner who just added a partner/accountant can
// confirm it reaches them. Capped per store per day because every send spends
// the shared Gmail quota.
export async function sendMeSampleSummary(): Promise<{ error?: string; salesCount?: number; recipients?: string[] }> {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "owner" || !profile.store_id) return { error: "notOwner" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "noEmail" };

  const dayStart = new Date(`${new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)}T00:00:00+05:30`);
  const { count } = await createAdminClient()
    .from("email_send_log")
    .select("id", { count: "exact", head: true })
    .eq("store_id", profile.store_id)
    .eq("trigger", "owner_sample")
    .gte("created_at", dayStart.toISOString());
  if ((count ?? 0) >= SAMPLES_PER_DAY) return { error: "sampleLimit" };

  // The sample matches what this store actually receives: a send time before
  // noon reports the previous full day, otherwise today so far.
  const { data: es } = await supabase
    .from("store_email_settings")
    .select("send_time, extra_recipients")
    .eq("store_id", profile.store_id)
    .maybeSingle<{ send_time: string; extra_recipients: string[] }>();
  const to = [...new Set([user.email.toLowerCase(), ...(es?.extra_recipients ?? [])])];
  const day = (es?.send_time ?? "23:00") < "12:00" ? "yesterday" : "today";

  try {
    const result = await sendSummaryNow({ storeId: profile.store_id, day, trigger: "owner_sample", to });
    return result.ok ? { salesCount: result.salesCount, recipients: to } : { error: "sendFailed" };
  } catch {
    return { error: "sendFailed" };
  }
}
