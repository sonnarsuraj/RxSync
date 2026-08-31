"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { phoneSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";

const TRIAL_DAYS = 14;

const signUpSchema = z
  .object({
    storeName: z.string().trim().min(1),
    ownerFullName: z.string().trim().min(1),
    ownerEmail: z.string().trim().email(),
    phone: phoneSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "passwordsDoNotMatch",
    path: ["confirmPassword"],
  });

export type SignUpState = {
  error?: string;
  fields?: any;
};

export async function signUp(_prevState: SignUpState, formData: FormData): Promise<SignUpState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(
    Object.entries(rawFields).filter(([k]) => !k.startsWith("$") && k !== "password" && k !== "confirmPassword"),
  );

  // Honeypot: a hidden field no real visitor fills in (CSS-hidden on the
  // form), but a naive signup bot filling every input will. Zero-infra spam
  // deterrent — pretend success rather than telling a bot what tripped it.
  if (formData.get("company_website")) {
    return { error: "signUpFailed", fields };
  }

  const parsed = signUpSchema.safeParse({
    storeName: formData.get("storeName"),
    ownerFullName: formData.get("ownerFullName"),
    ownerEmail: formData.get("ownerEmail"),
    phone: formData.get("phone") || undefined,
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const { storeName, ownerFullName, ownerEmail, phone, password } = parsed.data;

  const admin = createAdminClient();

  const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: ownerFullName },
  });

  if (createUserError || !createdUser.user) {
    return { error: "emailInUse", fields };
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
      created_by: createdUser.user.id,
    })
    .select("id")
    .single();

  if (storeError || !store) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    return { error: "signUpFailed", fields };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: createdUser.user.id,
    store_id: store.id,
    role: "owner",
    full_name: ownerFullName,
    phone: phone || null,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    await admin.from("stores").delete().eq("id", store.id);
    return { error: "signUpFailed", fields };
  }

  // Sign the new owner in immediately (the regular SSR client, so the
  // session cookie actually lands in the browser) instead of making them
  // re-enter the password they just chose.
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: ownerEmail, password });
  if (signInError) {
    redirect("/login");
  }

  await logAuditEvent({
    actorId: createdUser.user.id,
    storeId: store.id,
    action: "auth.signup_completed",
    details: { storeName, ownerEmail },
  });

  redirect("/dashboard");
}
