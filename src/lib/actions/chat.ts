"use server";

import { getCurrentProfile } from "@/lib/auth/get-profile";
import { saveChatMessages } from "@/lib/chat-history";

// "New conversation" in the widget — reuses saveChatMessages (the same function the API
// route persists through after every turn) with an empty array rather than a dedicated
// delete, so this can never drift from that path's upsert/store-scoping logic.
export async function clearChatHistory() {
  const profile = await getCurrentProfile();
  if (!profile) return;
  await saveChatMessages(profile.id, profile.store_id, []);
}
