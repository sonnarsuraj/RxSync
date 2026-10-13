"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/error-log";

const reportSchema = z.object({
  source: z.enum(["client", "global"]),
  message: z.string().max(2000),
  stack: z.string().max(8000).optional(),
  digest: z.string().max(200).optional(),
  path: z.string().max(400).optional(),
});

/**
 * Called by the error pages (src/app/error.tsx, global-error.tsx) when something crashes in
 * the browser. Works for signed-out visitors too, so it never requires a session; identity
 * is attached only when there is one. Bounded by logError's rate limit + dedupe.
 */
export async function reportClientError(input: z.infer<typeof reportSchema>): Promise<void> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return;

  let storeId: number | null = null;
  let userId: string | null = null;
  try {
    const profile = await getCurrentProfile(true);
    storeId = profile?.store_id ?? null;
    userId = profile?.id ?? null;
  } catch {
    // Signed out, or the auth layer is what crashed: log without identity.
  }

  await logError({
    ...parsed.data,
    storeId,
    userId,
    userAgent: (await headers()).get("user-agent"),
  });
}

/** Platform admin: mark an error resolved (a recurrence after this opens a fresh row). */
export async function resolveErrorLog(id: number): Promise<{ error?: string }> {
  const profile = await getCurrentProfile(true);
  if (profile?.role !== "platform_admin") return { error: "Unauthorized" };
  const { error } = await createAdminClient()
    .from("error_logs")
    .update({ resolved_at: new Date().toISOString() })
    .eq("id", id)
    .is("resolved_at", null);
  if (error) return { error: "Could not update this error." };
  revalidatePath("/admin", "layout");
  return {};
}
