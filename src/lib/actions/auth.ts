"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { isSafeRedirectPath , formFields } from "@/lib/utils";
import { issueEmailCode } from "@/lib/auth/email-codes";
import { markCodeSent, secondsUntilResend, setPendingEmail } from "@/lib/auth/pending-email";
import { isBlocked, recordAttempt } from "@/lib/auth/attempt-limiter";
import { getAuthSessionId } from "@/lib/auth/device-session";

const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export type SignInState = {
  error?: string;
  fields?: Record<string, string>;
};

export async function signIn(
  _prevState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "invalidCredentials", fields };
  }

  const headerList = await headers();
  const clientIp =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";

  const admin = createAdminClient();

  // Check rate limits BEFORE attempting authentication — read-only (p_check_only), so this
  // doesn't itself count as a failed attempt; otherwise every login would silently record
  // one phantom failure before the real credential check even runs, tripping the 5-attempt
  // threshold after ~2-3 genuine wrong passwords instead of 5.
  const { data: preCheck } = await admin.rpc("check_and_record_login_attempt", {
    p_email: parsed.data.email,
    p_ip: clientIp,
    p_check_only: true,
  });

  if (preCheck?.[0]?.is_blocked) {
    await logAuditEvent({
      action: "auth.login_rate_limited",
      details: { email: parsed.data.email },
      ipAddress: clientIp,
    });
    return { error: "rateLimited", fields };
  }

  const supabase = await createClient();
  const { data: authData, error } = await supabase.auth.signInWithPassword(parsed.data);

  // Supabase only reports this after the password itself was correct, so it is
  // safe to act on: the account exists but its email was never verified. Send
  // them to the code screen (with a fresh code unless one just went out)
  // instead of a misleading "incorrect password".
  if (error?.code === "email_not_confirmed") {
    const email = parsed.data.email.toLowerCase();
    await setPendingEmail("verify", email);
    // secondsUntilResend() alone isn't a real gate — it reads a cookie the
    // client controls, so a script that just doesn't send it back would get
    // a fresh email on every request. isBlocked/recordAttempt (the same
    // resend:<email> key resendVerificationCode uses) is the actual limit.
    const sendKey = `resend:${email}`;
    if ((await secondsUntilResend("verify")) === 0 && !(await isBlocked(admin, sendKey, clientIp))) {
      const result = await issueEmailCode(admin, email, "verify");
      if (result.ok) {
        await recordAttempt(admin, sendKey, clientIp);
        await markCodeSent("verify");
      }
    }
    redirect("/verify-email");
  }

  if (error || !authData?.user) {
    console.error("Login error:", error?.message);
    // Record failed login attempt
    await admin.rpc("check_and_record_login_attempt", {
      p_email: parsed.data.email,
      p_ip: clientIp,
      p_success: false,
    });

    await logAuditEvent({
      action: "auth.login_failed",
      details: { email: parsed.data.email, reason: error?.message },
      ipAddress: clientIp,
    });

    return { error: "invalidCredentials", fields };
  }

  // Clear rate limits & record successful attempt
  await admin.rpc("check_and_record_login_attempt", {
    p_email: parsed.data.email,
    p_ip: clientIp,
    p_success: true,
  });

  await logAuditEvent({
    actorId: authData.user.id,
    action: "auth.login_success",
    details: { email: authData.user.email },
    ipAddress: clientIp,
  });

  const next = formData.get("next");
  redirect(isSafeRedirectPath(next) ? next : "/");
}

// Called client-side (google-signin-button.tsx) right after signInWithIdToken()
// succeeds, before the redirect — signInWithIdToken itself runs entirely in
// the browser via the Supabase JS client, so nothing server-side ever saw
// that sign-in happen otherwise, unlike signIn() above which is a server
// action from the start. Distinguishes an existing owner/staff logging in
// from a brand-new Google identity about to go through /onboarding, the
// same way the (now-removed) OAuth-callback route used to.
export async function logGoogleSignIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  const headerList = await headers();
  const clientIp =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";

  await logAuditEvent({
    actorId: user.id,
    action: profile ? "auth.login_success" : "auth.oauth_signup_started",
    details: { email: user.email, provider: "google" },
    ipAddress: clientIp,
  });
}

export async function signOut() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    await logAuditEvent({
      actorId: user.id,
      action: "auth.logout",
      details: { email: user.email },
    });
  }
  // Free this device's slot immediately — otherwise signing out of one computer and into
  // another would hit the "already signed in" prompt until the old session timed out.
  try {
    const sessionId = await getAuthSessionId();
    if (sessionId) {
      await supabase.rpc("revoke_my_session", { p_session_id: sessionId, p_remove_auth: false });
    }
  } catch {
    // Best effort: the session times out by itself within minutes anyway.
  }
  await supabase.auth.signOut();
  redirect("/");
}
