import type { SupabaseClient } from "@supabase/supabase-js";
import { buildWelcomeEmail, type WelcomeLocale } from "@/lib/welcome-email-content";

/** Only a store this new gets a welcome: an old account that happens to pass through verification is never mailed. */
export const WELCOME_FRESH_STORE_DAYS = 14;

export type WelcomeResult = { sent: boolean; reason?: string };

type SendFn = (p: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  log: { kind: string; storeId: number; locale: string; trigger: string };
}) => Promise<{ ok: boolean }>;

/**
 * Sends the welcome email at most once per store. Skips (and says why) when the store is not new, a welcome already
 * went out, or the address is missing. Never throws: a mail problem must never get in the way of someone signing in.
 * `send` and `baseUrl` are passed in so the rules can be tested without a mail server.
 */
export async function sendWelcomeEmailWith(
  deps: { admin: SupabaseClient; send: SendFn; baseUrl: string; now?: Date },
  p: { storeId: number; to: string; locale: string },
): Promise<WelcomeResult> {
  try {
    if (!p.to || !p.to.includes("@")) return { sent: false, reason: "no address" };
    const locale: WelcomeLocale = p.locale === "hi" || p.locale === "mr" ? p.locale : "en";
    const now = deps.now ?? new Date();

    const { data: store } = await deps.admin.from("stores").select("name, created_at").eq("id", p.storeId).maybeSingle();
    if (!store) return { sent: false, reason: "no such store" };
    if (now.getTime() - new Date(store.created_at).getTime() > WELCOME_FRESH_STORE_DAYS * 86_400_000) return { sent: false, reason: "store is not new" };

    const { data: already } = await deps.admin.from("email_send_log").select("id").eq("kind", "welcome").eq("store_id", p.storeId).eq("ok", true).limit(1);
    if (already && already.length > 0) return { sent: false, reason: "already sent" };

    const { data: owner } = await deps.admin.from("profiles").select("full_name").eq("store_id", p.storeId).eq("role", "owner").limit(1).maybeSingle();
    const mail = buildWelcomeEmail({ locale, ownerName: owner?.full_name ?? null, storeName: store.name ?? "", baseUrl: deps.baseUrl });
    const res = await deps.send({ to: [p.to], ...mail, log: { kind: "welcome", storeId: p.storeId, locale, trigger: "signup" } });
    return res.ok ? { sent: true } : { sent: false, reason: "mail failed" };
  } catch {
    return { sent: false, reason: "error" };
  }
}
