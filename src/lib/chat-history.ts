import "server-only";
import type { UIMessage } from "ai";
import { createClient } from "@/lib/supabase/server";

// Keep the stored/loaded conversation bounded — an unbounded JSONB array would both grow
// the row forever and, more importantly, get sent whole to the model on every turn via
// convertToModelMessages, inflating cost/latency and eventually exceeding context length.
export const MAX_LOADED_MESSAGES = 30;
export const MAX_STORED_MESSAGES = 60;

// storeId scopes this to the *currently active* store context. The table is
// still one row per user (a deliberate simplification, not itself wrong —
// see the migration's own comment), but a platform_admin can impersonate a
// different store between visits; without this check they'd see the
// previous store's conversation (names, balances, stock figures) rendered
// as if it were about the store they're now looking at. If the stored
// row's store_id doesn't match, treat it as a fresh conversation rather
// than risk cross-store data appearing in the wrong context — the old
// content isn't deleted, just not surfaced until that store is current again.
export async function getChatHistory(userId: string, storeId: number | null): Promise<UIMessage[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("chat_conversations")
    .select("messages, store_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!data || data.store_id !== storeId) return [];

  const messages = (data.messages as UIMessage[] | null) ?? [];
  return messages.slice(-MAX_LOADED_MESSAGES);
}

export async function saveChatMessages(
  userId: string,
  storeId: number | null,
  messages: UIMessage[],
): Promise<void> {
  const supabase = await createClient();
  await supabase.from("chat_conversations").upsert({
    user_id: userId,
    store_id: storeId,
    messages: messages.slice(-MAX_STORED_MESSAGES),
    updated_at: new Date().toISOString(),
  });
}
