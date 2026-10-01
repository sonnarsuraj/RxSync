import { timingSafeEqual } from "node:crypto";
import { runDueDailySummaries } from "@/lib/daily-summary/service";

// Called every 15 minutes by Supabase pg_cron (private.dispatch_daily_summary,
// POST) and once a night by Vercel Cron as a backup (GET, vercel.json). Both
// send "Authorization: Bearer <CRON_SECRET>". Sending is idempotent per
// store per day (daily_summary_runs), so overlapping calls are harmless.
export const maxDuration = 60;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    // Stop starting new stores ~15 s before the platform limit.
    const result = await runDueDailySummaries({ deadline: Date.now() + (maxDuration - 15) * 1000 });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Run failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
