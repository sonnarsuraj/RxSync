import "server-only";
import { cookies } from "next/headers";

// Remembers which address a code was sent to, so the code screen survives a
// refresh and the user isn't asked to retype it. httpOnly: only ever read
// server-side.
//
// Scoped by flow ("verify" vs "reset") with two separate cookie pairs rather
// than one shared pair: this app is built for pharmacy counters, where a
// shared front-desk device starting one flow (e.g. a forgot-password request)
// while another is already in progress (e.g. a pending signup verification)
// is a realistic scenario, not just a multi-tab edge case — a single shared
// cookie let the second flow silently overwrite the first one's pending email,
// so the first person's correct code would fail against the wrong address.
export type PendingFlow = "verify" | "reset";
export const RESEND_COOLDOWN_SECONDS = 60;

function cookieNames(flow: PendingFlow) {
  return { email: `rxsync_pending_email_${flow}`, sentAt: `rxsync_code_sent_at_${flow}` };
}

const cookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60,
};

export async function setPendingEmail(flow: PendingFlow, email: string) {
  (await cookies()).set(cookieNames(flow).email, email.trim().toLowerCase(), cookieOptions);
}

export async function getPendingEmail(flow: PendingFlow): Promise<string | null> {
  return (await cookies()).get(cookieNames(flow).email)?.value ?? null;
}

export async function markCodeSent(flow: PendingFlow) {
  (await cookies()).set(cookieNames(flow).sentAt, String(Date.now()), cookieOptions);
}

export async function secondsUntilResend(flow: PendingFlow): Promise<number> {
  const sentAt = Number((await cookies()).get(cookieNames(flow).sentAt)?.value);
  if (!Number.isFinite(sentAt)) return 0;
  const remaining = sentAt + RESEND_COOLDOWN_SECONDS * 1000 - Date.now();
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export async function clearPendingEmail(flow: PendingFlow) {
  const store = await cookies();
  const names = cookieNames(flow);
  // Pass the same path used to set them — a bare-name delete doesn't
  // necessarily reapply path/secure/sameSite, and a mismatch would leave the
  // original cookie live instead of clearing it.
  store.delete({ name: names.email, path: "/" });
  store.delete({ name: names.sentAt, path: "/" });
}
