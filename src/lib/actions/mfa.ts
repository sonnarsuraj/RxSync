"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createHash, randomInt } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";

// Excludes visually-ambiguous characters (0/O, 1/I/L) since these are hand-typed
// from a printed/saved list during an already-stressful "I'm locked out" moment.
const RECOVERY_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const RECOVERY_CODE_COUNT = 10;

function generateRecoveryCode(): string {
  let code = "";
  for (let i = 0; i < 10; i++) {
    code += RECOVERY_CODE_ALPHABET[randomInt(RECOVERY_CODE_ALPHABET.length)];
    if (i === 4) code += "-";
  }
  return code;
}

function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(code.toUpperCase().replace(/[^A-Z0-9]/g, "")).digest("hex");
}

function normalizeRecoveryCodeInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export type MFAStatus = {
  isEnabled: boolean;
  factorId?: string;
  assuranceLevel?: {
    current: string | null;
    next: string | null;
  };
};

export async function getMFAStatus(): Promise<MFAStatus> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { isEnabled: false };
  }

  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) {
    return { isEnabled: false };
  }

  const totpFactor = data.totp.find((f) => f.status === "verified");
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  return {
    isEnabled: Boolean(totpFactor),
    factorId: totpFactor?.id,
    assuranceLevel: assurance
      ? {
          current: assurance.currentLevel,
          next: assurance.nextLevel,
        }
      : undefined,
  };
}

export type EnrollMFAResult = {
  error?: string;
  factorId?: string;
  qrCode?: string;
  secret?: string;
  uri?: string;
};

export async function enrollMFA(): Promise<EnrollMFAResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated" };
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "RxSync Pharmacy",
    friendlyName: user.email || "Store Account",
  });

  if (error || !data) {
    return { error: "enrollFailed" };
  }

  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

export type VerifyMFAResult = {
  error?: string;
  success?: boolean;
  recoveryCodes?: string[];
};

/**
 * Generates a fresh batch of one-time recovery codes for the current user,
 * invalidating any previous batch. Codes are returned in plaintext exactly once —
 * only their hash is ever stored — so the caller must show/let the user save them
 * immediately; they can't be retrieved again after this call returns.
 */
export async function generateRecoveryCodes(): Promise<{ codes?: string[]; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated" };
  }

  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => generateRecoveryCode());
  const admin = createAdminClient();

  // Regenerating invalidates whatever the user had before — they can only ever
  // act on the most recently displayed batch.
  await admin.from("mfa_recovery_codes").delete().eq("user_id", user.id);

  const { error } = await admin.from("mfa_recovery_codes").insert(
    codes.map((code) => ({ user_id: user.id, code_hash: hashRecoveryCode(code) })),
  );

  if (error) {
    return { error: "recoveryCodesGenerationFailed" };
  }

  await logAuditEvent({
    actorId: user.id,
    action: "auth.mfa_recovery_codes_generated",
  });

  return { codes };
}

export async function verifyMFAEnrollment(
  factorId: string,
  code: string,
): Promise<VerifyMFAResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated" };
  }

  const { data: challengeData, error: challengeError } =
    await supabase.auth.mfa.challenge({ factorId });

  if (challengeError || !challengeData) {
    return { error: challengeError?.message || "challengeFailed" };
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challengeData.id,
    code: code.trim(),
  });

  if (verifyError) {
    return { error: "invalidMfaCode" };
  }

  await logAuditEvent({
    actorId: user.id,
    action: "auth.mfa_enabled",
    details: { factorId },
  });

  const { codes: recoveryCodes } = await generateRecoveryCodes();

  revalidatePath("/dashboard/settings");
  return { success: true, recoveryCodes };
}

export async function unenrollMFA(factorId: string, code: string): Promise<VerifyMFAResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated" };
  }

  // Require the current TOTP code before letting the second factor be removed —
  // otherwise a hijacked session (stolen cookie, shared device, XSS) could strip
  // 2FA protection with a single click and no further proof of possession.
  if (!code || !code.trim()) {
    return { error: "invalidMfaCode" };
  }

  const { data: challengeData, error: challengeError } =
    await supabase.auth.mfa.challenge({ factorId });

  if (challengeError || !challengeData) {
    return { error: "challengeFailed" };
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challengeData.id,
    code: code.trim(),
  });

  if (verifyError) {
    return { error: "invalidMfaCode" };
  }

  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    return { error: "unenrollFailed" };
  }

  // Recovery codes only make sense while a TOTP factor exists to recover access
  // to — leaving them around after MFA is disabled is just standing attack surface.
  const admin = createAdminClient();
  await admin.from("mfa_recovery_codes").delete().eq("user_id", user.id);

  await logAuditEvent({
    actorId: user.id,
    action: "auth.mfa_disabled",
    details: { factorId },
  });

  revalidatePath("/dashboard/settings");
  return { success: true };
}

export async function verifyMFALogin(
  factorId: string,
  code: string,
): Promise<VerifyMFAResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated" };
  }

  const headerList = await headers();
  const clientIp =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";

  // Reuse the same rate limiter as password login — otherwise a stolen/hijacked
  // session sitting at aal1 could brute-force the 6-digit TOTP with unlimited
  // attempts and no audit trail.
  const admin = createAdminClient();
  const { data: preCheck } = await admin.rpc("check_and_record_login_attempt", {
    p_email: user.email || user.id,
    p_ip: clientIp,
    p_check_only: true,
  });

  if (preCheck?.[0]?.is_blocked) {
    await logAuditEvent({
      actorId: user.id,
      action: "auth.mfa_login_rate_limited",
      ipAddress: clientIp,
    });
    return { error: "rateLimited" };
  }

  const { data: challengeData, error: challengeError } =
    await supabase.auth.mfa.challenge({ factorId });

  if (challengeError || !challengeData) {
    return { error: "challengeFailed" };
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challengeData.id,
    code: code.trim(),
  });

  if (verifyError) {
    await admin.rpc("check_and_record_login_attempt", {
      p_email: user.email || user.id,
      p_ip: clientIp,
      p_success: false,
    });
    await logAuditEvent({
      actorId: user.id,
      action: "auth.mfa_login_failed",
      ipAddress: clientIp,
    });
    return { error: "invalidMfaCode" };
  }

  await admin.rpc("check_and_record_login_attempt", {
    p_email: user.email || user.id,
    p_ip: clientIp,
    p_success: true,
  });

  await logAuditEvent({
    actorId: user.id,
    action: "auth.mfa_login_verified",
    ipAddress: clientIp,
  });

  return { success: true };
}

/**
 * Lost-authenticator escape hatch: verifying a valid, unused recovery code
 * disables MFA entirely for this account (unenrolls every TOTP factor) rather
 * than just granting one aal2 session. This is deliberate, not a shortcut —
 * Supabase's own aal2 tracking only advances through its real mfa.verify() API,
 * so there is no way for this app to grant aal2 out-of-band; disabling the (now
 * assumed-inaccessible) factor is what lets proxy.ts's aal1-vs-aal2 gate stop
 * blocking this user, and matches how GitHub/Google recovery codes work in
 * practice — a burned code gets you back in, then you re-enroll a working device.
 */
export async function verifyRecoveryCode(rawCode: string): Promise<VerifyMFAResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "notAuthenticated" };
  }

  const normalized = normalizeRecoveryCodeInput(rawCode);
  if (normalized.length < 8) {
    return { error: "invalidRecoveryCode" };
  }

  const headerList = await headers();
  const clientIp =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown";

  // Same rate limiter as the TOTP challenge — an 8-character code from a 32-symbol
  // alphabet is high entropy, but unlimited guesses is still unlimited guesses.
  const admin = createAdminClient();
  const { data: preCheck } = await admin.rpc("check_and_record_login_attempt", {
    p_email: user.email || user.id,
    p_ip: clientIp,
    p_check_only: true,
  });

  if (preCheck?.[0]?.is_blocked) {
    await logAuditEvent({
      actorId: user.id,
      action: "auth.mfa_recovery_rate_limited",
      ipAddress: clientIp,
    });
    return { error: "rateLimited" };
  }

  const hash = hashRecoveryCode(normalized);
  const { data: match } = await admin
    .from("mfa_recovery_codes")
    .select("id")
    .eq("user_id", user.id)
    .eq("code_hash", hash)
    .is("used_at", null)
    .maybeSingle();

  if (!match) {
    await admin.rpc("check_and_record_login_attempt", {
      p_email: user.email || user.id,
      p_ip: clientIp,
      p_success: false,
    });
    await logAuditEvent({
      actorId: user.id,
      action: "auth.mfa_recovery_failed",
      ipAddress: clientIp,
    });
    return { error: "invalidRecoveryCode" };
  }

  await admin.from("mfa_recovery_codes").update({ used_at: new Date().toISOString() }).eq("id", match.id);

  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  for (const factor of factorsData?.totp ?? []) {
    await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }

  // The batch is now spent — a recovery code login means MFA is being disabled,
  // so any other unused codes from this batch are moot too.
  await admin.from("mfa_recovery_codes").delete().eq("user_id", user.id);

  await admin.rpc("check_and_record_login_attempt", {
    p_email: user.email || user.id,
    p_ip: clientIp,
    p_success: true,
  });

  await logAuditEvent({
    actorId: user.id,
    action: "auth.mfa_recovery_used",
    ipAddress: clientIp,
  });

  revalidatePath("/dashboard/settings");
  return { success: true };
}
