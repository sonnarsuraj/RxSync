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

// Count of this store's own tickets with an admin reply they haven't seen
// yet — feeds the profile-menu badge. Reads v_feedback_unseen_replies
// (security_invoker, still enforces feedback_select_same_store), not the
// base table directly — PostgREST can't filter on store_reply_seen_at <
// reply_updated_at (column-to-column) itself, so that comparison lives in
// the view. The explicit .eq("store_id", ...) on top isn't redundant with
// that RLS: feedback also has feedback_platform_admin_all (OR-combined with
// feedback_select_same_store), so a platform_admin impersonating one store
// would otherwise get the count across every store instead of just the one
// they're looking at — same reasoning as every tool query in api/chat/route.ts.
export async function getUnseenFeedbackReplyCount() {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return 0;

  const supabase = await createClient();
  const { count } = await supabase
    .from("v_feedback_unseen_replies")
    .select("id", { count: "exact", head: true })
    .eq("store_id", profile.store_id);

  return count ?? 0;
}

// Called when the store visits its own Feedback page — marks every reply
// they can currently see as seen. Goes through mark_feedback_replies_seen()
// (SECURITY DEFINER RPC), not a direct .update() — there is deliberately no
// store-side UPDATE policy on `feedback` at all (see the 2026-09-29
// migration's header), so this narrow RPC is the only way a store can touch
// their own ticket row, and only this one column.
// No revalidatePath() here: this always runs mid-render of the very page
// whose data it affects (dashboard/feedback/page.tsx calls it before its own
// fetch), which is fully dynamic (cookies()-based auth) and never cached —
// there's nothing stale to invalidate. Calling revalidatePath() during a
// render is unsupported and throws (Next.js's own revalidate.js guard),
// which silently blanked this entire page before this was removed.
export async function markFeedbackRepliesSeen() {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_feedback_replies_seen");
  if (error) console.error("mark_feedback_replies_seen failed:", error);
}

export async function updateFeedback(
  id: number,
  status: "open" | "in_progress" | "resolved",
  adminNotes: string,
  storeMessage: string,
  replyAttachmentPath?: string | null,
  replyAttachmentMimeType?: string | null,
) {
  const profile = await getCurrentProfile(true);
  if (!profile || profile.role !== "platform_admin") {
    throw new Error("Unauthorized");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("feedback")
    .update({
      status,
      admin_notes: adminNotes.trim() || null,
      store_message: storeMessage.trim() || null,
      reply_attachment_path: replyAttachmentPath ?? null,
      reply_attachment_mime_type: replyAttachmentPath ? (replyAttachmentMimeType ?? null) : null,
    })
    .eq("id", id);

  if (error) throw new Error(error.message);

  revalidatePath("/admin/feedback");
  revalidatePath("/dashboard/feedback");
}

/**
 * Signed URL for either the original submission's attachment or the admin's
 * reply attachment, keyed by feedback row + which one — not a raw path
 * string, so a caller can't fish for an arbitrary object even though the
 * underlying storage RLS would already block cross-store access on its own.
 * Platform admin can view any ticket's attachments; a store user can only
 * view attachments on their own store's ticket (this is also the fix for
 * "users should be able to see their submitted feedback screenshot" — the
 * storage policy already allowed it, only this action was admin-only).
 */
export async function getFeedbackAttachmentUrl(feedbackId: number, which: "attachment" | "reply_attachment") {
  const profile = await getCurrentProfile(true);
  if (!profile) throw new Error("Unauthorized");

  const supabase = await createClient();
  const { data: row, error: rowError } = await supabase
    .from("feedback")
    .select("store_id, attachment_path, reply_attachment_path")
    .eq("id", feedbackId)
    .single();

  if (rowError || !row) throw new Error("Feedback ticket not found.");

  const isOwnStore = profile.store_id != null && row.store_id === profile.store_id;
  if (profile.role !== "platform_admin" && !isOwnStore) {
    throw new Error("Unauthorized");
  }

  const path = which === "attachment" ? row.attachment_path : row.reply_attachment_path;
  if (!path) throw new Error("No attachment on this ticket.");

  const { data, error } = await supabase.storage
    .from("feedback-attachments")
    .createSignedUrl(path, 3600);

  if (error || !data) {
    throw new Error(error?.message ?? "Could not load the attachment.");
  }

  return data.signedUrl;
}

export type MyFeedbackRow = {
  id: number;
  type: "bug" | "suggestion" | "question" | "other";
  title: string;
  description: string;
  attachment_path: string | null;
  status: "open" | "in_progress" | "resolved";
  store_message: string | null;
  reply_attachment_path: string | null;
  created_at: string;
  profiles: { full_name: string } | null;
};

// Deliberately excludes admin_notes — that's internal-only, never shown to
// the submitting store, even though RLS itself is row- not column-scoped.
// store_message/reply_attachment_path ARE included — the admin's deliberate
// reply to this store, text and (optionally) a file.
export async function getMyStoreFeedback(): Promise<MyFeedbackRow[]> {
  const profile = await getCurrentProfile();
  if (!profile || !profile.store_id) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("feedback")
    .select(
      "id, type, title, description, attachment_path, status, store_message, reply_attachment_path, created_at, profiles(full_name)",
    )
    .order("created_at", { ascending: false });

  return (data as MyFeedbackRow[] | null) ?? [];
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
