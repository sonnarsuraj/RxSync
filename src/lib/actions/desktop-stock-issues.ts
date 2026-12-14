"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { canEditInventory, getCurrentProfile } from "@/lib/auth/get-profile";

export async function resolveSaleStockIssue(issueId: number): Promise<{ error?: string }> {
  if (!Number.isInteger(issueId) || issueId <= 0) {
    return { error: "invalidInput" };
  }

  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) {
    return { error: "notAuthorized" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("sale_stock_issues")
    .update({
      resolved_at: new Date().toISOString(),
      resolved_by: profile.id,
    })
    .eq("id", issueId)
    .eq("store_id", profile.store_id)
    .is("resolved_at", null);

  if (error) {
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard");
  return {};
}

/** Owner/pharmacist: an offline bill the server refused has been handled (e.g. made again). */
export async function resolveDesktopRefusedBill(id: number): Promise<{ error?: string }> {
  if (!Number.isInteger(id) || id <= 0) {
    return { error: "invalidInput" };
  }

  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canEditInventory(profile.role)) {
    return { error: "notAuthorized" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("desktop_refused_bills")
    .update({ resolved_at: new Date().toISOString(), resolved_by: profile.id })
    .eq("id", id)
    .eq("store_id", profile.store_id)
    .is("resolved_at", null);

  if (error) {
    return { error: "saveFailed" };
  }

  revalidatePath("/dashboard");
  return {};
}
