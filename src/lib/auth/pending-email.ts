import "server-only";
import { cookies } from "next/headers";

// Remembers which address a verification / password-reset code was sent to, so
// the code screen survives a refresh and the user isn't asked to retype it.
// httpOnly: the value is only ever read server-side.
const EMAIL_COOKIE = "rxsync_pending_email";
const SENT_COOKIE = "rxsync_code_sent_at";
export const RESEND_COOLDOWN_SECONDS = 60;

const cookieOptions = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60,
};

export async function setPendingEmail(email: string) {
  (await cookies()).set(EMAIL_COOKIE, email.trim().toLowerCase(), cookieOptions);
}

export async function getPendingEmail(): Promise<string | null> {
  return (await cookies()).get(EMAIL_COOKIE)?.value ?? null;
}

export async function markCodeSent() {
  (await cookies()).set(SENT_COOKIE, String(Date.now()), cookieOptions);
}

export async function secondsUntilResend(): Promise<number> {
  const sentAt = Number((await cookies()).get(SENT_COOKIE)?.value);
  if (!Number.isFinite(sentAt)) return 0;
  const remaining = sentAt + RESEND_COOLDOWN_SECONDS * 1000 - Date.now();
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export async function clearPendingEmail() {
  const store = await cookies();
  store.delete(EMAIL_COOKIE);
  store.delete(SENT_COOKIE);
}
