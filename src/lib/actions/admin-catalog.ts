"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";

// Moderation of the medicines stores added to the shared catalog. Only a platform admin may hide or show one, and only
// rows that stores added (source = 'community'): the verified rows (government lists, the brand list) can't be touched here.
// Hiding (not deleting) matters: a deleted row would be published again the next time two stores add the same name,
// while a hidden row stays hidden.

export async function setCommunityEntryHidden(id: number, hidden: boolean): Promise<{ error?: string }> {
  const profile = await getCurrentProfile(true);
  if (profile?.role !== "platform_admin") return { error: "Unauthorized" };
  if (!Number.isInteger(id) || id <= 0) return { error: "Invalid entry" };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("drug_reference_catalog")
    .update({ hidden })
    .eq("id", id)
    .eq("source", "community")
    .select("id, name")
    .maybeSingle();
  if (error || !data) return { error: "Could not update this entry" };

  await logAuditEvent({
    actorId: profile.id,
    action: hidden ? "catalog.community_hidden" : "catalog.community_shown",
    targetId: String(id),
    details: { name: data.name },
  });
  revalidatePath("/admin/catalog");
  return {};
}
