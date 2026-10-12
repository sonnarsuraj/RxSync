"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { getClientIp, isBlocked, recordAttempt, recordSuccess } from "@/lib/auth/attempt-limiter";
import { issueEmailCode } from "@/lib/auth/email-codes";
import { getAuthSessionId } from "@/lib/auth/device-session";
import {
  clearPendingEmail,
  getPendingEmail,
  markCodeSent,
  secondsUntilResend,
  setPendingEmail,
} from "@/lib/auth/pending-email";
import { firstZodErrorCode, strongPasswordSchema } from "@/lib/validators";

const emailSchema = z.string().trim().toLowerCase().email();
const codeSchema = z.string().regex(/^\d{6,10}$/);

const resetSchema = z
  .object({
    code: codeSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "passwordsDoNotMatch",
    path: ["confirmPassword"],
  });

export type PasswordResetState = {
  error?: string;
};

export async function requestPasswordReset(
  _prevState: PasswordResetState,
  formData: FormData,
): Promise<PasswordResetState> {
  const parsedEmail = emailSchema.safeParse(formData.get("email"));
  if (!parsedEmail.success) return { error: "invalidEmail" };
  const email = parsedEmail.data;

  const ip = await getClientIp();
  const admin = createAdminClient();
  const sendKey = `resend:${email}`;
  if (await isBlocked(admin, sendKey, ip)) return { error: "tooManyAttempts" };

  // Within the resend cooldown for this same address the previous code is still
  // valid, so skip the send and go straight to the code screen.
  const withinCooldown = (await getPendingEmail("reset")) === email && (await secondsUntilResend("reset")) > 0;
  if (!withinCooldown) {
    const result = await issueEmailCode(admin, email, "reset");
    if (!result.ok && result.reason === "sendFailed") return { error: "sendFailed" };
    // "userNotFound" falls through on purpose: the response must look the same
    // whether or not the address has an account.
    await recordAttempt(admin, sendKey, ip);
    await markCodeSent("reset");
  }

  await setPendingEmail("reset", email);
  await logAuditEvent({ action: "auth.password_reset_requested", details: { email }, ipAddress: ip });
  redirect("/reset-password");
}

export async function resetPassword(
  _prevState: PasswordResetState,
  formData: FormData,
): Promise<PasswordResetState> {
  const parsedEmail = emailSchema.safeParse((await getPendingEmail("reset")) ?? formData.get("email"));
  if (!parsedEmail.success) return { error: "emailRequired" };
  const email = parsedEmail.data;

  const parsed = resetSchema.safeParse({
    code: String(formData.get("code") ?? "").replace(/\D/g, ""),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    // A malformed code and a weak password both fail schema validation; tell
    // them apart so the message points at the right field.
    const codeIssue = parsed.error.issues.find((i) => i.path[0] === "code");
    return { error: codeIssue ? "codeFormat" : firstZodErrorCode(parsed.error) };
  }

  const ip = await getClientIp();
  const admin = createAdminClient();
  if (await isBlocked(admin, email, ip)) return { error: "tooManyAttempts" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: parsed.data.code, type: "recovery" });
  if (error || !data.session || !data.user) {
    await recordAttempt(admin, email, ip);
    return { error: "invalidCode" };
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (updateError) {
    // verifyOtp() above already started a real session (that's how it proves the
    // code was right) — if the password update then fails, sign back out rather
    // than leave that session live. Otherwise the user is authenticated on
    // /reset-password, which proxy.ts's AUTH_ONLY_PATHS then redirects away from
    // on their very next submit, breaking the retry this error message asks for.
    await supabase.auth.signOut();
    return { error: updateError.code === "same_password" ? "samePassword" : "resetFailed" };
  }

  await recordSuccess(admin, email, ip);
  // The code proved mailbox ownership; end any other session that may have been
  // signed in with the old password.
  await supabase.auth.signOut({ scope: "others" });
  // Free those devices' login slots too, so this device isn't told they're still in use.
  try {
    const keep = await getAuthSessionId();
    if (keep) await supabase.rpc("revoke_my_other_sessions", { p_keep_session_id: keep });
  } catch {
    // Best effort: stale slots time out by themselves within minutes.
  }
  await clearPendingEmail("reset");
  await logAuditEvent({
    actorId: data.user.id,
    action: "auth.password_reset_completed",
    details: { email },
    ipAddress: ip,
  });

  redirect("/");
}
