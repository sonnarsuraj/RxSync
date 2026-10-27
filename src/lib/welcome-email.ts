import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/app-url";
import { sendWelcomeEmailWith } from "@/lib/welcome-email-core";

/** The one-time welcome email for a store's new owner. Safe to call after every sign-in step: it sends at most once. */
export function sendWelcomeEmail(storeId: number, to: string, locale: string) {
  return sendWelcomeEmailWith({ admin: createAdminClient(), send: sendEmail, baseUrl: getAppBaseUrl() }, { storeId, to, locale });
}
