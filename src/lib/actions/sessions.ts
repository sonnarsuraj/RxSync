"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { claimCurrentSession, getAuthSessionId } from "@/lib/auth/device-session";
import { logAuditEvent } from "@/lib/audit";
import { getCurrentProfile } from "@/lib/auth/get-profile";

export type SessionCheck = "ok" | "conflict" | "revoked" | "staff_not_allowed";

/**
 * Called every minute by every open dashboard tab. Keeps this device's slot alive and is
 * how a device that was signed out from elsewhere (or whose plan changed) finds out.
 */
export async function heartbeatSession(): Promise<{ status: SessionCheck }> {
  const res = await claimCurrentSession(false);
  return { status: res.status };
}

/** "End that session and continue here": takes the slot, signing out the other device(s). */
export async function takeOverSession(): Promise<{ status: SessionCheck }> {
  const res = await claimCurrentSession(true);
  if (res.status === "ok") {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await logAuditEvent({
        actorId: user.id,
        action: "auth.session_taken_over",
        details: { email: user.email },
      });
    }
  }
  return { status: res.status };
}

/** Signs one of the caller's OTHER devices out (Settings → Active devices). */
export async function signOutDevice(sessionId: string): Promise<{ error?: string }> {
  const current = await getAuthSessionId();
  if (!sessionId || sessionId === current) return { error: "invalid" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_my_session", {
    p_session_id: sessionId,
    p_remove_auth: true,
  });
  if (error) return { error: "failed" };

  revalidatePath("/dashboard/settings");
  return {};
}

/** Platform admin: signs one of a store's devices out (store detail page). */
export async function adminSignOutDevice(sessionId: string): Promise<{ error?: string }> {
  const profile = await getCurrentProfile(true);
  if (profile?.role !== "platform_admin") return { error: "Unauthorized" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_revoke_session", { p_session_id: sessionId });
  if (error) return { error: "Could not sign that device out." };

  revalidatePath("/admin", "layout");
  return {};
}
