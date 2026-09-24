import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";

// The Auth admin API has no lookup-by-email, so this pages through the user
// list. Fine at the current scale and only used on rare paths (a repeated
// signup, a code resend) — swap for a SECURITY DEFINER lookup function before
// the user count reaches the tens of thousands.
export async function findAuthUserByEmail(admin: SupabaseClient, email: string): Promise<User | null> {
  const target = email.trim().toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === target);
    if (hit) return hit;
    if (data.users.length < perPage) return null;
  }
  return null;
}
