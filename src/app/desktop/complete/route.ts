import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, isBlocked, recordAttempt, recordSuccess } from "@/lib/auth/attempt-limiter";
import { logAuditEvent } from "@/lib/audit";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code") ?? "";
  const origin = request.nextUrl.origin;

  if (!/^[a-f0-9]{64}$/.test(code)) {
    return NextResponse.redirect(new URL("/login?error=desktop_auth_invalid", origin));
  }

  const clientIp = await getClientIp();
  const admin = createAdminClient();

  if (await isBlocked(admin, "desktop-auth-complete", clientIp)) {
    return NextResponse.redirect(new URL("/login?error=rate_limited", origin));
  }

  const codeHash = crypto.createHash("sha256").update(code).digest("hex");
  const nowIso = new Date().toISOString();

  const { data: row, error: consumeError } = await admin
    .from("desktop_auth_codes")
    .update({ used_at: nowIso })
    .eq("code_hash", codeHash)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .select("user_id, id_token")
    .maybeSingle();

  if (consumeError || !row) {
    await recordAttempt(admin, "desktop-auth-complete", clientIp);
    return NextResponse.redirect(new URL("/login?error=desktop_auth_expired", origin));
  }

  const supabase = await createClient();
  const { data: authData, error: signInError } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: row.id_token,
  });

  if (signInError || !authData?.user) {
    await recordAttempt(admin, "desktop-auth-complete", clientIp);
    return NextResponse.redirect(new URL("/login?error=desktop_auth_failed", origin));
  }

  await recordSuccess(admin, "desktop-auth-complete", clientIp);

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", authData.user.id)
    .maybeSingle();

  await logAuditEvent({
    actorId: authData.user.id,
    action: profile ? "auth.login_success" : "auth.oauth_signup_started",
    details: { email: authData.user.email, provider: "google_desktop" },
    ipAddress: clientIp,
  });

  return NextResponse.redirect(new URL(profile ? "/dashboard" : "/onboarding", origin));
}
