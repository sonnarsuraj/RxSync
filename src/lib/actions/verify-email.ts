"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { sendWelcomeEmail } from "@/lib/welcome-email";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { getClientIp, isBlocked, recordAttempt, recordSuccess } from "@/lib/auth/attempt-limiter";
import { findAuthUserByEmail } from "@/lib/auth/find-user";
import { issueEmailCode } from "@/lib/auth/email-codes";
import {
  clearPendingEmail,
  getPendingEmail,
  markCodeSent,
  secondsUntilResend,
  setPendingEmail,
} from "@/lib/auth/pending-email";

const emailSchema = z.string().trim().toLowerCase().email();
// Supabase's email OTP length is a project setting (8 digits here, 6 by default),
// so accept the whole supported range instead of hardcoding one length.
const codeSchema = z.string().regex(/^\d{6,10}$/);

export type VerifyState = {
  error?: string;
  notice?: string;
};

async function resolveEmail(formData: FormData): Promise<string | null> {
  const candidate = (await getPendingEmail("verify")) ?? formData.get("email");
  const parsed = emailSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export async function verifyEmailCode(_prevState: VerifyState, formData: FormData): Promise<VerifyState> {
  const email = await resolveEmail(formData);
  if (!email) return { error: "emailRequired" };

  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  if (!codeSchema.safeParse(code).success) return { error: "codeFormat" };

  const ip = await getClientIp();
  const admin = createAdminClient();
  if (await isBlocked(admin, email, ip)) return { error: "tooManyAttempts" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });

  if (error || !data.session || !data.user) {
    await recordAttempt(admin, email, ip);
    return { error: "invalidCode" };
  }

  await recordSuccess(admin, email, ip);
  await clearPendingEmail("verify");
  await logAuditEvent({
    actorId: data.user.id,
    action: "auth.email_verified",
    details: { email },
    ipAddress: ip,
  });

  // First time this owner gets in: one welcome email (at most once per store, and only for a new store; it never
  // throws, so it can never get in the way of signing in). Sent after the response so the redirect is not delayed.
  const { data: ownerProfile } = await admin.from("profiles").select("store_id, role").eq("id", data.user.id).maybeSingle();
  if (ownerProfile?.role === "owner" && ownerProfile.store_id) {
    const storeId = Number(ownerProfile.store_id);
    const locale = await getLocale();
    after(() => sendWelcomeEmail(storeId, email, locale));
  }

  redirect("/dashboard");
}

export async function resendVerificationCode(_prevState: VerifyState, formData: FormData): Promise<VerifyState> {
  const email = await resolveEmail(formData);
  if (!email) return { error: "emailRequired" };
  if ((await secondsUntilResend("verify")) > 0) return { error: "resendTooSoon" };

  const ip = await getClientIp();
  const admin = createAdminClient();
  const sendKey = `resend:${email}`;
  if (await isBlocked(admin, sendKey, ip)) return { error: "tooManyAttempts" };

  // Only an existing, still-unverified account gets a code. Everyone else gets
  // the identical response, so this can't be used to probe which emails are
  // registered — and a code is never sent to a verified account, since a
  // "verify" code would also work as a sign-in code.
  const user = await findAuthUserByEmail(admin, email);
  if (user && !user.email_confirmed_at) {
    const result = await issueEmailCode(admin, email, "verify");
    if (!result.ok) return { error: "sendFailed" };
  }

  await recordAttempt(admin, sendKey, ip);
  await setPendingEmail("verify", email);
  await markCodeSent("verify");
  return { notice: "codeSent" };
}
