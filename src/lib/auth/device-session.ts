import "server-only";
import { headers, cookies } from "next/headers";
import { after } from "next/server";
import { defaultLocale, isSupportedLocale } from "@/i18n/config";
import { sendNewDeviceEmail } from "@/lib/new-device-email";
import { createClient } from "@/lib/supabase/server";
import { parseDevice, type DeviceClass } from "@/lib/device-info";

export type ConflictingSession = { device_class: DeviceClass; label: string; last_seen_at: string };

export type SessionStatus =
  | { status: "ok" }
  | { status: "conflict"; limit: number; deviceClass: DeviceClass; sessions: ConflictingSession[] }
  | { status: "revoked" }
  | { status: "staff_not_allowed" };

const OK: SessionStatus = { status: "ok" };

// The database treats a session unseen for 5 minutes as gone (claim_session). Re-check a
// little before that, so a long-idle tab re-claims its slot instead of silently losing it.
const FRESH_MS = 4 * 60 * 1000;

/** The Supabase auth session id of the current request (the JWT's `session_id` claim). */
export async function getAuthSessionId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const id = (data?.claims as { session_id?: string } | undefined)?.session_id;
    return id ?? null;
  } catch {
    return null;
  }
}

type ClaimResult = {
  status?: string;
  new_device?: boolean;
  limit?: number;
  device_class?: DeviceClass;
  sessions?: ConflictingSession[];
};

/**
 * Registers/refreshes this browser's session and enforces the device limits
 * (public.claim_session). With `force`, ends the other session(s) that were in the way.
 *
 * Fails OPEN on any unexpected error: a bug or outage in session tracking must never lock
 * paying customers out of their pharmacy counter. The cost is that limits aren't enforced
 * while it's broken, which is the right trade for a fair-use guard.
 */
export async function claimCurrentSession(force = false): Promise<SessionStatus> {
  try {
    const sessionId = await getAuthSessionId();
    if (!sessionId) return OK;

    const device = parseDevice((await headers()).get("user-agent"));
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("claim_session", {
      p_session_id: sessionId,
      p_device_class: device.deviceClass,
      p_device_label: device.label,
      p_force: force,
    });
    if (error || !data) {
      if (error) console.error("claim_session failed:", error.message);
      return OK;
    }

    const res = data as ClaimResult;

    // A browser/OS this account hasn't used lately just signed in: tell the account owner by email.
    // Sent after the response so it never slows the page; failures are swallowed inside.
    if (res.status === "ok" && res.new_device) {
      try {
        const { data: claims } = await supabase.auth.getClaims();
        const email = (claims?.claims as { email?: string } | undefined)?.email;
        if (email && !email.endsWith("@example.com")) {
          const cookieLocale = (await cookies()).get("locale")?.value;
          const locale = isSupportedLocale(cookieLocale) ? cookieLocale : defaultLocale;
          after(() =>
            sendNewDeviceEmail({
              to: email,
              locale,
              deviceLabel: device.label,
              deviceClass: device.deviceClass,
              storeId: null,
            }),
          );
        }
      } catch (err) {
        console.error("new-device notice skipped:", err);
      }
    }

    switch (res.status) {
      case "conflict":
        return {
          status: "conflict",
          limit: res.limit ?? 1,
          deviceClass: res.device_class ?? device.deviceClass,
          sessions: res.sessions ?? [],
        };
      case "revoked":
        return { status: "revoked" };
      case "staff_not_allowed":
        return { status: "staff_not_allowed" };
      default:
        return OK;
    }
  } catch (err) {
    console.error("claimCurrentSession failed:", err);
    return OK;
  }
}

/**
 * Cheap per-request check for the dashboard layout: one primary-key read when this
 * session is already registered and recently active (the normal case), and the full claim
 * only for a brand-new, stale or revoked one.
 */
export async function ensureSession(): Promise<SessionStatus> {
  try {
    const sessionId = await getAuthSessionId();
    if (!sessionId) return OK;

    const supabase = await createClient();
    const { data: row, error } = await supabase
      .from("user_sessions")
      .select("revoked_at, last_seen_at")
      .eq("id", sessionId)
      .maybeSingle();
    if (error) {
      console.error("user_sessions read failed:", error.message);
      return OK;
    }

    if (row?.revoked_at) return { status: "revoked" };
    if (row && Date.now() - new Date(row.last_seen_at).getTime() < FRESH_MS) return OK;
    return claimCurrentSession(false);
  } catch (err) {
    console.error("ensureSession failed:", err);
    return OK;
  }
}
