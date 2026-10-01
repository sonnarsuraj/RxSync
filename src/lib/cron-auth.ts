import "server-only";
import { timingSafeEqual } from "node:crypto";

// Scheduler calls (Supabase pg_cron via pg_net, and Vercel Cron) send
// "Authorization: Bearer <CRON_SECRET>". Constant-time compare.
export function isAuthorizedCron(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
