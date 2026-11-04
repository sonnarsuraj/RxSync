"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { logAuditEvent } from "@/lib/audit";
import { POLICY_VERSION, termsAccepted } from "@/lib/consent";

export type AcceptTermsState = { error?: string };

/** The owner or staff member ticks "I agree" on the accept-terms screen shown at sign-in. Recorded on their own profile. */
export async function acceptTerms(_prev: AcceptTermsState, formData: FormData): Promise<AcceptTermsState> {
  // skipImpersonation: the person consenting is the signed-in user, never the store a platform admin is viewing.
  const profile = await getCurrentProfile(true);
  if (!profile) redirect("/login");
  if (!termsAccepted(formData)) return { error: "termsRequired" };

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ terms_accepted_version: POLICY_VERSION, terms_accepted_at: new Date().toISOString() })
    .eq("id", profile.id);
  if (error) return { error: "saveFailed" };

  await logAuditEvent({
    actorId: profile.id,
    storeId: profile.store_id,
    action: "auth.terms_accepted",
    details: { version: POLICY_VERSION, via: "sign-in screen", role: profile.role },
  });
  redirect("/dashboard");
}
