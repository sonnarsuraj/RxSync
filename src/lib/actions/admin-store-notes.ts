"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";

// Private support notes on a store (admin_store_notes, admin-only RLS).

async function requireAdmin() {
  const profile = await getCurrentProfile(true);
  return profile?.role === "platform_admin" ? profile : null;
}

const noteSchema = z.object({ storeId: z.number().int().positive(), body: z.string().trim().min(1).max(2000) });

export async function addStoreNote(input: z.infer<typeof noteSchema>): Promise<{ error?: string }> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return { error: "Write a note of up to 2000 characters." };
  const supabase = await createClient();
  const { error } = await supabase.from("admin_store_notes").insert({ store_id: parsed.data.storeId, body: parsed.data.body });
  if (error) return { error: "Could not save the note." };
  revalidatePath(`/admin/stores/${parsed.data.storeId}`);
  return {};
}

export async function deleteStoreNote(noteId: number, storeId: number): Promise<{ error?: string }> {
  if (!(await requireAdmin())) return { error: "Unauthorized" };
  const supabase = await createClient();
  const { error } = await supabase.from("admin_store_notes").delete().eq("id", noteId);
  if (error) return { error: "Could not delete the note." };
  revalidatePath(`/admin/stores/${storeId}`);
  return {};
}
