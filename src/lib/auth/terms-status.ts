import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * The Terms/Privacy version this login accepted: null = never, a version string = accepted that one, undefined =
 * could not be read (the column does not exist yet, or a query failed). Undefined lets the person through, because a
 * missing answer must never lock someone out of their own store. One primary-key read, deduped per request.
 */
export const getTermsVersion = cache(async (profileId: string): Promise<string | null | undefined> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("profiles").select("terms_accepted_version").eq("id", profileId).maybeSingle();
    if (error || !data) return undefined;
    return (data as { terms_accepted_version: string | null }).terms_accepted_version ?? null;
  } catch {
    return undefined;
  }
});
