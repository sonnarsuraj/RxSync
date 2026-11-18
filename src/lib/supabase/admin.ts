import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { watchedFetch } from "./watched-fetch";

/**
 * Privileged client that bypasses RLS. Only ever import this from
 * server-only code (Route Handlers, Server Actions) that performs
 * platform-admin operations such as provisioning a new store — never
 * from anything that runs in or is reachable by the browser.
 */
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    {
      // Unexpected DB failures go to /admin/errors (see watched-fetch.ts).
      global: { fetch: watchedFetch },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  );
}
