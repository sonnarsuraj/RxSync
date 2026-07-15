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

  const supabase = createAdminClient();
  const { error } = await supabase.from("platform_announcements").insert({
    title,
    message,
    type,
    is_active: true,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/admin/announcements");
  revalidatePath("/dashboard", "layout");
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
