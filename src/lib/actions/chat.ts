"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import type { UIMessage } from "ai";
import { createClient } from "@/lib/supabase/server";
import { saveChatMessages, MAX_STORED_MESSAGES } from "@/lib/chat-history";

// "New conversation" in the widget — reuses saveChatMessages (the same function the API
// route persists through after every turn) with an empty array rather than a dedicated
// delete, so this can never drift from that path's upsert/store-scoping logic.
export async function clearChatHistory() {
  const profile = await getCurrentProfile();
  if (!profile) return;
  await saveChatMessages(profile.id, profile.store_id, []);
}

// The assistant now answers locally (lib/chat-offline.ts + chat-quick-data), so the widget
// persists the conversation itself instead of the old /api/chat route doing it per turn.
// Client-supplied JSON: keep only well-formed messages and cap count and size.
const MAX_SAVED_JSON_BYTES = 300_000;

export async function saveChatHistory(messages: unknown) {
  const profile = await getCurrentProfile();
  if (!profile || !Array.isArray(messages)) return;
  const clean = messages
    .filter(
      (m): m is UIMessage =>
        typeof m === "object" &&
        m !== null &&
        typeof (m as UIMessage).id === "string" &&
        ((m as UIMessage).role === "user" || (m as UIMessage).role === "assistant") &&
        Array.isArray((m as UIMessage).parts),
    )
    .slice(-MAX_STORED_MESSAGES);
  if (JSON.stringify(clean).length > MAX_SAVED_JSON_BYTES) return;
  await saveChatMessages(profile.id, profile.store_id, clean);
}

/**
 * Counts a message the offline assistant couldn't answer (public.record_chat_miss, migration 20261124150000), so
 * the most common misses can be turned into new rules (/admin/chat-misses). Best effort: never blocks the reply.
 */
export async function recordChatMiss(text: unknown) {
  if (typeof text !== "string") return;
  const sample = text.trim().slice(0, 200);
  if (!sample) return;
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return;
  const supabase = await createClient();
  await supabase.rpc("record_chat_miss", { p_text: sample });
}
