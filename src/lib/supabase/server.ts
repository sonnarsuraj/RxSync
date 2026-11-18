import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { watchedFetch } from "./watched-fetch";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      // Unexpected DB failures go to /admin/errors (see watched-fetch.ts).
      global: { fetch: watchedFetch },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // setAll called from a Server Component — safe to ignore because
            // the middleware refreshes the session on every request instead.
          }
        },
      },
    },
  );
}
