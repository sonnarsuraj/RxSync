import "server-only";
import type { UIMessage } from "ai";
import { createClient } from "@/lib/supabase/server";

// Keep the stored/loaded conversation bounded — an unbounded JSONB array would both grow
// the row forever and, more importantly, get sent whole to the model on every turn via
// convertToModelMessages, inflating cost/latency and eventually exceeding context length.
const MAX_LOADED_MESSAGES = 30;
const MAX_STORED_MESSAGES = 60;

export async function getChatHistory(userId: string): Promise<UIMessage[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("chat_conversations")
    .select("messages")
    .eq("user_id", userId)
    .maybeSingle();

  const messages = (data?.messages as UIMessage[] | null) ?? [];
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
