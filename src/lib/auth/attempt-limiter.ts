import "server-only";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

// Thin wrappers over the same check_and_record_login_attempt RPC that login and
// signup already use (5 failures per email-or-IP per 15 minutes). Wrong codes
// are recorded under the real email; code *sends* under "resend:<email>" so
// they can't be used to mail-bomb an address.

export async function getClientIp(): Promise<string> {
  const headerList = await headers();
  return (
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headerList.get("x-real-ip") ||
    "unknown"
  );
}

export async function isBlocked(admin: SupabaseClient, key: string, ip: string): Promise<boolean> {
  const { data } = await admin.rpc("check_and_record_login_attempt", {
    p_email: key,
    p_ip: ip,
    p_check_only: true,
  });
  return Boolean(data?.[0]?.is_blocked);
}

export async function recordAttempt(admin: SupabaseClient, key: string, ip: string) {
  await admin.rpc("check_and_record_login_attempt", { p_email: key, p_ip: ip, p_success: false });
}

export async function recordSuccess(admin: SupabaseClient, key: string, ip: string) {
  await admin.rpc("check_and_record_login_attempt", { p_email: key, p_ip: ip, p_success: true });
}
