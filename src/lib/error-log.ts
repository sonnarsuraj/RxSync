import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Minimal first-party error log (public.error_logs), replacing the removed Sentry. Server
 * errors arrive through `onRequestError` (src/instrumentation.ts); browser errors through the
 * `reportClientError` server action. One open row per fingerprint with an occurrence counter.
 *
 * Hard rules: logging must NEVER throw or slow a request down, and it must not be abusable —
 * so writes are rate limited per server instance and identical errors are collapsed.
 */
export type ErrorSource = "server" | "client" | "global";

export type ErrorLogInput = {
  source: ErrorSource;
  message: string;
  stack?: string | null;
  digest?: string | null;
  path?: string | null;
  storeId?: number | null;
  userId?: string | null;
  userAgent?: string | null;
};

// Per server instance (serverless instances are short-lived, so this is a soft guard against
// a runaway loop or a spammer, not an exact quota).
const MAX_WRITES_PER_MINUTE = 40;
const writeTimes: number[] = [];
const lastSeenByFingerprint = new Map<string, number>();
const SAME_ERROR_COOLDOWN_MS = 5_000;

function underRateLimit(now: number) {
  while (writeTimes.length && now - writeTimes[0] > 60_000) writeTimes.shift();
  if (writeTimes.length >= MAX_WRITES_PER_MINUTE) return false;
  writeTimes.push(now);
  return true;
}

/** Same bug => same fingerprint: ids, numbers and uuids in the message/path are folded away. */
export function errorFingerprint(source: ErrorSource, message: string, path?: string | null) {
  const normMessage = message
    .split("\n")[0]
    .toLowerCase()
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<uuid>")
    .replace(/\d+/g, "<n>")
    .slice(0, 200);
  const normPath = (path ?? "").split("?")[0].replace(/\/\d+/g, "/:id").slice(0, 150);
  return createHash("sha1").update(`${source}|${normMessage}|${normPath}`).digest("hex");
}

const cut = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);

export async function logError(input: ErrorLogInput): Promise<void> {
  try {
    const now = Date.now();
    const message = (input.message || "Unknown error").slice(0, 500);
    const fingerprint = errorFingerprint(input.source, message, input.path);

    const last = lastSeenByFingerprint.get(fingerprint);
    if (last && now - last < SAME_ERROR_COOLDOWN_MS) return;
    if (!underRateLimit(now)) return;
    lastSeenByFingerprint.set(fingerprint, now);
    if (lastSeenByFingerprint.size > 500) lastSeenByFingerprint.clear();

    const admin = createAdminClient();
    const touch = async () => {
      const { data: open } = await admin
        .from("error_logs")
        .select("id, occurrences")
        .eq("fingerprint", fingerprint)
        .is("resolved_at", null)
        .maybeSingle<{ id: number; occurrences: number }>();
      if (!open) return false;
      await admin
        .from("error_logs")
        .update({ occurrences: open.occurrences + 1, last_seen_at: new Date().toISOString() })
        .eq("id", open.id);
      return true;
    };

    if (await touch()) return;
    const { error } = await admin.from("error_logs").insert({
      source: input.source,
      message,
      stack: cut(input.stack, 4000),
      digest: cut(input.digest, 100),
      path: cut(input.path, 300),
      store_id: input.storeId ?? null,
      user_id: input.userId ?? null,
      user_agent: cut(input.userAgent, 300),
      fingerprint,
    });
    // Two requests raced to create the same open row: the unique index rejected ours.
    if (error?.code === "23505") await touch();
  } catch (err) {
    console.error("logError failed:", err);
  }
}
