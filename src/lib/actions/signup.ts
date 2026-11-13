"use server";

import { formFields } from "@/lib/utils";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { provisionOwnerStore } from "@/lib/store-provisioning";
import { requiredPhoneSchema, strongPasswordSchema, firstZodErrorCode } from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";
import { findAuthUserByEmail } from "@/lib/auth/find-user";
import { issueEmailCode } from "@/lib/auth/email-codes";
import { markCodeSent, setPendingEmail } from "@/lib/auth/pending-email";
import { POLICY_VERSION, termsAccepted } from "@/lib/consent";

const signUpSchema = z
  .object({
    storeName: z.string().trim().min(1),
    ownerFullName: z.string().trim().min(1),
    ownerEmail: z.string().trim().email(),
    phone: requiredPhoneSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string().optional(),
  })
  .refine((data) => !data.confirmPassword || data.password === data.confirmPassword, {
    message: "passwordsDoNotMatch",
    path: ["confirmPassword"],
  });

export type SignUpState = {
  error?: string;
  fields?: Record<string, string>;
};

type NewOwner = {
  password: string;
  storeName: string;
  ownerFullName: string;
  phone?: string | null;
};

// An account that never verified its email can't sign in, so it holds no data
// beyond the store row created at signup. A repeated signup for the same
// address takes it over (new password, new names) instead of failing with
// "email in use" — otherwise anyone could lock a real owner out of their own
// address just by registering it first. Returns the store id, or null on failure.
async function reclaimUnverifiedAccount(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  owner: NewOwner,
): Promise<number | null> {
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    password: owner.password,
    user_metadata: { full_name: owner.ownerFullName },
  });
  if (updateError) return null;

  const { data: profile } = await admin.from("profiles").select("store_id").eq("id", userId).maybeSingle();
  if (profile?.store_id) {
    await admin
      .from("stores")
      .update({ name: owner.storeName, phone: owner.phone || null })
      .eq("id", profile.store_id);
    await admin
      .from("profiles")
      .update({ full_name: owner.ownerFullName, phone: owner.phone || null })
      .eq("id", userId);
    return profile.store_id;
  }

  const provisioned = await provisionOwnerStore({
    userId,
    storeName: owner.storeName,
    ownerFullName: owner.ownerFullName,
    phone: owner.phone,
  });
  return provisioned.success ? provisioned.storeId : null;
}

export async function signUp(_prevState: SignUpState, formData: FormData): Promise<SignUpState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(
    Object.entries(rawFields).filter(([k]) => !k.startsWith("$") && k !== "password" && k !== "confirmPassword"),
  );

  // Honeypot: a hidden field no real visitor fills in (CSS-hidden on the
  // form), but a naive signup bot filling every input will. Zero-infra spam
  // deterrent — pretend success rather than telling a bot what tripped it.
  if (formData.get("company_website")) {
    return { error: "signUpFailed", fields };
  }

  // Consent is a clear action by the person: the "I agree" box must be ticked (the form also blocks the button).
  if (!termsAccepted(formData)) return { error: "termsRequired", fields };

  const parsed = signUpSchema.safeParse({
    storeName: formData.get("storeName"),
    ownerFullName: formData.get("ownerFullName"),
    ownerEmail: formData.get("ownerEmail"),
    phone: formData.get("phone") ?? "",
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword") || undefined,
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const { storeName, ownerFullName, phone, password } = parsed.data;
  const ownerEmail = parsed.data.ownerEmail.toLowerCase();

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

  const owner: NewOwner = { password, storeName, ownerFullName, phone };
  const recordFailure = () =>
    admin.rpc("check_and_record_login_attempt", { p_email: ownerEmail, p_ip: clientIp, p_success: false });

  // Created unverified: the email must be confirmed with a code before this
  // account can sign in (Supabase itself refuses password login until then).
  const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password,
    email_confirm: false,
    user_metadata: { full_name: ownerFullName },
  });

  let storeId: number;

  if (createUserError || !createdUser.user) {
    const isDuplicate =
      createUserError?.code === "email_exists" || createUserError?.code === "user_already_exists";

    if (!isDuplicate) {
      // Only a real duplicate should say "email already in use" — a weak
      // password rejected by Supabase, an outage, or a rate limit used to be
      // reported the same way, sending the user to check an email that was fine.
      await recordFailure();
      return { error: createUserError?.code === "weak_password" ? "passwordWeak" : "signUpFailed", fields };
    }

    const existing = await findAuthUserByEmail(admin, ownerEmail);
    if (!existing || existing.email_confirmed_at) {
      await recordFailure();
      if (existing) {
        const { data: existingProfile } = await admin
          .from("profiles")
          .select("role")
          .eq("id", existing.id)
          .maybeSingle();

        if (existingProfile?.role === "owner") {
          return { error: "emailInUseAsOwner", fields };
        }
        if (
          existingProfile?.role &&
          ["staff", "pharmacist", "accountant"].includes(existingProfile.role)
        ) {
          return { error: "emailInUseAsStaff", fields };
        }
      }
      return { error: "emailInUse", fields };
    }

    const reclaimedStoreId = await reclaimUnverifiedAccount(admin, existing.id, owner);
    if (reclaimedStoreId === null) {
      await recordFailure();
      return { error: "signUpFailed", fields };
    }
    storeId = reclaimedStoreId;
  } else {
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
    storeId = provisionResult.storeId;
  }

  // The account exists but can't be used until the code below is entered. If
  // the email can't be sent right now (mailbox limit, outage) the account stays,
  // and submitting the form again retries the send via the takeover path above.
  const sent = await issueEmailCode(admin, ownerEmail, "verify");
  if (!sent.ok) {
    return { error: "verificationEmailFailed", fields };
  }

  // Deliberately does NOT call recordSuccess here: nothing has actually been
  // proven yet at this point (no code entered, no login) — this endpoint is
  // public and unauthenticated, so treating "submitted the signup form" as a
  // rate-limiter "success" would let anyone wipe their own IP's failed-login
  // history on demand (check_and_record_login_attempt clears by email OR ip),
  // laundering a brute-force attempt against a real account from the same IP.
  // The real success signal is completing verification — recorded there instead.
  // Remember it on the owner's profile too, so the sign-in screen does not ask again (best effort: it only asks once more).
  await admin
    .from("profiles")
    .update({ terms_accepted_version: POLICY_VERSION, terms_accepted_at: new Date().toISOString() })
    .eq("store_id", storeId)
    .eq("role", "owner");
  // Proof of consent: what was accepted, and when (the audit log stamps the time and IP).
  await logAuditEvent({
    storeId,
    action: "auth.terms_accepted",
    details: { version: POLICY_VERSION, via: "email", ownerEmail },
    ipAddress: clientIp,
  });
  await logAuditEvent({
    storeId,
    action: "auth.signup_pending_verification",
    details: { storeName, ownerEmail },
    ipAddress: clientIp,
  });

  await setPendingEmail("verify", ownerEmail);
  await markCodeSent("verify");
  redirect("/verify-email");
}
