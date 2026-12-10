import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, isBlocked, recordAttempt, recordSuccess } from "@/lib/auth/attempt-limiter";

const RequestSchema = z.object({
  idToken: z.string().min(20).max(16384),
  state: z.string().regex(/^[a-zA-Z0-9_-]{16,128}$/),
});

export async function POST(request: Request) {
  const clientIp = await getClientIp();
  const admin = createAdminClient();

  if (await isBlocked(admin, "desktop-auth-code", clientIp)) {
    return NextResponse.json({ error: "rateLimited" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalidRequest" }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalidRequest" }, { status: 400 });
  }

  // Verify the Firebase Google ID token using an ephemeral (cookie-less) Supabase client.
  const verifier = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data: authData, error: authError } = await verifier.auth.signInWithIdToken({
    provider: "google",
    token: parsed.data.idToken,
  });

  if (authError || !authData?.user) {
    await recordAttempt(admin, "desktop-auth-code", clientIp);
    return NextResponse.json({ error: "authFailed" }, { status: 401 });
  }

  const code = crypto.randomBytes(32).toString("hex");
  const codeHash = crypto.createHash("sha256").update(code).digest("hex");
  const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();

  // Best-effort cleanup of expired codes.
  await admin.from("desktop_auth_codes").delete().lt("expires_at", new Date().toISOString());

  const { error: insertError } = await admin.from("desktop_auth_codes").insert({
    code_hash: codeHash,
    user_id: authData.user.id,
    state: parsed.data.state,
    id_token: parsed.data.idToken,
    expires_at: expiresAt,
  });

  if (insertError) {
    return NextResponse.json({ error: "serverError" }, { status: 500 });
  }

  await recordSuccess(admin, "desktop-auth-code", clientIp);

  const redirectUrl = `rxsync://auth?code=${encodeURIComponent(code)}&state=${encodeURIComponent(parsed.data.state)}`;
  return NextResponse.json({ redirectUrl });
}
