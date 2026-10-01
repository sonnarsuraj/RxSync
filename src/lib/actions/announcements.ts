"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";

export async function createAnnouncement(formData: FormData) {
  const profile = await getCurrentProfile(true);

  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const title = formData.get("title") as string;
  const message = formData.get("message") as string;
  const type = formData.get("type") as string;

  // Targeting + schedule. datetime-local values carry no zone; the form says
  // "India time", so they're pinned to +05:30 here.
  const audienceRaw = String(formData.get("audience") || "all");
  const audience = ["all", "trial", "pro", "free", "stores"].includes(audienceRaw) ? audienceRaw : "all";
  const targetStoreIds = formData
    .getAll("target_store_ids")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (audience === "stores" && targetStoreIds.length === 0) {
    // Returned, not thrown: production builds hide thrown Server Action
    // messages, and this one is meant for the admin to read.
    return { error: "Pick at least one store, or choose a different audience." };
  }
  const toIst = (v: FormDataEntryValue | null) => {
    const s = typeof v === "string" ? v.trim() : "";
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? new Date(`${s}:00+05:30`).toISOString() : null;
  };
  const startsAt = toIst(formData.get("starts_at"));
  const endsAt = toIst(formData.get("ends_at"));
  if (startsAt && endsAt && endsAt <= startsAt) {
    return { error: "'Hide after' must be later than 'Show from'." };
  }

  const supabase = createAdminClient();
  const { error } = await supabase.from("platform_announcements").insert({
    title,
    message,
    type,
    is_active: true,
    audience,
    target_store_ids: audience === "stores" ? targetStoreIds : null,
    starts_at: startsAt,
    ends_at: endsAt,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/admin/announcements");
  revalidatePath("/dashboard", "layout");
  return {};
}

export async function toggleAnnouncement(id: number, currentStatus: boolean) {
  const profile = await getCurrentProfile(true);

  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = createAdminClient();
  const { error } = await supabase
    .from("platform_announcements")
    .update({ is_active: !currentStatus })
    .eq("id", id);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/admin/announcements");
  revalidatePath("/dashboard", "layout");
}
