"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";

const createFeedbackSchema = z.object({
  type: z.enum(["bug", "suggestion", "question", "other"]),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000),
  attachmentPath: z.string().trim().max(500).optional(),
  attachmentMimeType: z.string().trim().max(100).optional(),
});

export type CreateFeedbackInput = z.infer<typeof createFeedbackSchema>;

export async function createFeedback(input: CreateFeedbackInput) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) {
    throw new Error("You must be signed in to a store to send feedback.");
  }

  const parsed = createFeedbackSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("Please check the form and try again.");
  }

  const supabase = await createClient();
  const { error } = await supabase.from("feedback").insert({
    store_id: profile.store_id,
    created_by: profile.id,
    type: parsed.data.type,
    title: parsed.data.title,
    description: parsed.data.description,
    attachment_path: parsed.data.attachmentPath ?? null,
    attachment_mime_type: parsed.data.attachmentMimeType ?? null,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/admin/feedback");
}

export async function updateFeedback(id: number, status: "open" | "in_progress" | "resolved", adminNotes: string) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("feedback")
    .update({ status, admin_notes: adminNotes.trim() || null })
    .eq("id", id);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/feedback");
}

export async function getFeedbackAttachmentUrl(path: string) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.storage
    .from("feedback-attachments")
    .createSignedUrl(path, 3600);

  if (error || !data) {
    throw new Error(error?.message ?? "Could not load the attachment.");
  }

  return data.signedUrl;
}

export async function getOpenFeedbackCount() {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") return 0;

  const supabase = await createClient();
  const { count } = await supabase
    .from("feedback")
    .select("id", { count: "exact", head: true })
    .eq("status", "open");

  return count ?? 0;
}
