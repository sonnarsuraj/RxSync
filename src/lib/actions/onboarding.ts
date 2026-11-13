"use server";

import { formFields } from "@/lib/utils";
import { redirect } from "next/navigation";
import { POLICY_VERSION, termsAccepted } from "@/lib/consent";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { sendWelcomeEmail } from "@/lib/welcome-email";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { provisionOwnerStore } from "@/lib/store-provisioning";
import { requiredPhoneSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";

const onboardingSchema = z.object({
  storeName: z.string().trim().min(1),
  ownerFullName: z.string().trim().min(1),
  phone: requiredPhoneSchema,
});

export type OnboardingState = {
  error?: string;
  fields?: Record<string, string>;
};

// Completes account setup for a brand-new Google sign-in (dashboard/layout.tsx's no-profile
// branch sends anyone with a session but no `profiles` row here). Shares its store+profile
// creation with signup.ts via provisionOwnerStore() — the only difference is this path
// skips admin.auth.admin.createUser, since the auth user already exists from
// Firebase/signInWithIdToken.
export async function completeOnboarding(
  _prevState: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));

  if (!termsAccepted(formData)) return { error: "termsRequired", fields };

  const parsed = onboardingSchema.safeParse({
    storeName: formData.get("storeName"),
    ownerFullName: formData.get("ownerFullName"),
    phone: formData.get("phone") ?? "",
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const { storeName, ownerFullName, phone } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createAdminClient();

  // Re-check for a race/double-submit: if a profile already showed up for
  // this user since the callback redirected them here, don't create a
  // second store for the same person.
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  if (existingProfile) {
    redirect("/");
  }

  const provisionResult = await provisionOwnerStore({
    userId: user.id,
    storeName,
    ownerFullName,
    phone,
  });

  if (!provisionResult.success) {
    return { error: "onboardingFailed", fields };
  }

  const store = { id: provisionResult.storeId };

  await admin
    .from("profiles")
    .update({ terms_accepted_version: POLICY_VERSION, terms_accepted_at: new Date().toISOString() })
    .eq("id", user.id);
  await logAuditEvent({
    actorId: user.id,
    storeId: store.id,
    action: "auth.terms_accepted",
    details: { version: POLICY_VERSION, via: "google", ownerEmail: user.email },
  });
  await logAuditEvent({
    actorId: user.id,
    storeId: store.id,
    action: "auth.signup_completed",
    details: { storeName, ownerEmail: user.email, via: "google" },
  });

  // One welcome email for the new owner (at most once per store; never throws), after the response.
  if (user.email) {
    const ownerEmail = user.email;
    const locale = await getLocale();
    after(() => sendWelcomeEmail(store.id, ownerEmail, locale));
  }

  redirect("/dashboard");
}
