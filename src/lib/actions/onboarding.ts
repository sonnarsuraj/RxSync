"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { phoneSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";

const TRIAL_DAYS = 14;

const onboardingSchema = z.object({
  storeName: z.string().trim().min(1),
  ownerFullName: z.string().trim().min(1),
  phone: phoneSchema,
});

export type OnboardingState = {
  error?: string;
  fields?: any;
};

// Completes account setup for a brand-new Google sign-in (dashboard/layout.tsx's no-profile
// branch sends anyone with a session but no `profiles` row here). Mirrors signup.ts's
// store+profile creation — just without admin.auth.admin.createUser, since the auth user
// already exists from Firebase/signInWithIdToken.
export async function completeOnboarding(
  _prevState: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));

  const parsed = onboardingSchema.safeParse({
    storeName: formData.get("storeName"),
    ownerFullName: formData.get("ownerFullName"),
    phone: formData.get("phone") || undefined,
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

  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_DAYS);

  const { data: store, error: storeError } = await admin
    .from("stores")
    .insert({
      name: storeName,
      phone: phone || null,
      subscription_status: "trial",
      trial_ends_at: trialEndsAt.toISOString(),
      created_by: user.id,
    })
    .select("id")
    .single();

  if (storeError || !store) {
    return { error: "onboardingFailed", fields };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: user.id,
    store_id: store.id,
    role: "owner",
    full_name: ownerFullName,
    phone: phone || null,
  });

  if (profileError) {
    await admin.from("stores").delete().eq("id", store.id);
    return { error: "onboardingFailed", fields };
  }

  await logAuditEvent({
    actorId: user.id,
    storeId: store.id,
    action: "auth.signup_completed",
    details: { storeName, ownerEmail: user.email, via: "google" },
  });

  redirect("/dashboard");
}
