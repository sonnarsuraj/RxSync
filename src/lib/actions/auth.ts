"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit";
import { isSafeRedirectPath } from "@/lib/utils";

const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export type SignInState = {
  error?: string;
  fields?: any;
};

export async function signIn(
  _prevState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const rawFields = Object.fromEntries(formData.entries());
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
  await supabase.auth.signOut();
  redirect("/");
}
