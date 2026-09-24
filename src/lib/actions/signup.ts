"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { provisionOwnerStore } from "@/lib/store-provisioning";
import { phoneSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";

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

  const headerList = await headers();
  const clientIp =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";

  const admin = createAdminClient();

  // Reuses auth.ts's login rate limiter as-is — no honeypot-equivalent
  // covers a scripted client that fills every field convincingly, and
  // unlike login this had no throttle at all (create_and_record_login_attempt
  // per its own name is login-shaped, but functionally it's just "track
  // failed/successful attempts by email+ip over a 15-minute window," which
  // fits signup abuse just as well: repeated store creation from one
  // source trips the same 5-attempt threshold). p_check_only so this pass
  // itself never counts as an attempt.
  const { data: preCheck } = await admin.rpc("check_and_record_login_attempt", {
    p_email: ownerEmail,
    p_ip: clientIp,
    p_check_only: true,
  });

  if (preCheck?.[0]?.is_blocked) {
    await logAuditEvent({
      action: "auth.signup_rate_limited",
      details: { ownerEmail },
      ipAddress: clientIp,
    });
    return { error: "rateLimited", fields };
  }

  const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: ownerFullName },
  });

  if (createUserError || !createdUser.user) {
    await admin.rpc("check_and_record_login_attempt", {
      p_email: ownerEmail,
      p_ip: clientIp,
      p_success: false,
    });
    // Only a real duplicate should say "email already in use" — a weak
    // password rejected by Supabase, an outage, or a rate limit used to be
    // reported the same way, sending the user to check an email that was fine.
    if (createUserError?.code === "email_exists" || createUserError?.code === "user_already_exists") {
      return { error: "emailInUse", fields };
    }
    if (createUserError?.code === "weak_password") {
      return { error: "passwordWeak", fields };
    }
    return { error: "signUpFailed", fields };
  }

  const provisionResult = await provisionOwnerStore({
    userId: createdUser.user.id,
    storeName,
    ownerFullName,
    phone,
  });

  if (!provisionResult.success) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    return { error: "signUpFailed", fields };
  }

  const store = { id: provisionResult.storeId };

  // These three don't depend on each other, so they run together instead of
  // as three sequential round trips while the new owner waits on the button:
  // - clears any prior failed attempts for this email/ip, same as a
  //   successful login does — a few earlier typos shouldn't leave someone
  //   sitting artificially close to the threshold after they do succeed;
  // - signs the new owner in immediately (the regular SSR client, so the
  //   session cookie actually lands in the browser) instead of making them
  //   re-enter the password they just chose;
  // - records the signup (logAuditEvent swallows its own errors).
  const supabase = await createClient();
  const [, { error: signInError }] = await Promise.all([
    admin.rpc("check_and_record_login_attempt", {
      p_email: ownerEmail,
      p_ip: clientIp,
      p_success: true,
    }),
    supabase.auth.signInWithPassword({ email: ownerEmail, password }),
    logAuditEvent({
      actorId: createdUser.user.id,
      storeId: store.id,
      action: "auth.signup_completed",
      details: { storeName, ownerEmail },
    }),
  ]);
  if (signInError) {
    redirect("/login");
  }

  redirect("/dashboard");
}
