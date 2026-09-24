import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendCodeEmail, type CodeEmailKind } from "@/lib/email";

export type IssueCodeResult = { ok: true } | { ok: false; reason: "userNotFound" | "sendFailed" };

// Codes are generated with the Auth admin API and emailed by us (Supabase's own
// mailer only reaches team members). A "verify" code is a magic-link code, which
// Supabase accepts via verifyOtp({ type: "email" }) and which also confirms an
// unverified account; a "reset" code is a recovery code. Issuing a new code
// invalidates the previous one.
export async function issueEmailCode(
  admin: SupabaseClient,
  email: string,
  kind: CodeEmailKind,
): Promise<IssueCodeResult> {
  const { data, error } =
    kind === "verify"
      ? await admin.auth.admin.generateLink({ type: "magiclink", email })
      : await admin.auth.admin.generateLink({ type: "recovery", email });

  if (error) {
    return { ok: false, reason: error.code === "user_not_found" ? "userNotFound" : "sendFailed" };
  }

  const code = data.properties?.email_otp;
  if (!code) return { ok: false, reason: "sendFailed" };

  try {
    await sendCodeEmail(email, code, kind);
  } catch (err) {
    console.error("Failed to send auth email:", err);
    return { ok: false, reason: "sendFailed" };
  }
  return { ok: true };
}
