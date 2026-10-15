import { isAuthorizedCron } from "@/lib/cron-auth";
import { runRenewalReminders } from "@/lib/renewals/service";
import { runAdminDigest } from "@/lib/admin-digest/service";
import { runAbandonedPaymentNudges } from "@/lib/abandoned-payment/service";

// Called by Supabase pg_cron at 10:00 and 13:00 IST (job rxsync-daily-ops).
// The 13:00 call is a retry: reminders are unique per store/stage/period and
// the digest is claimed once per day, so it only sends what 10:00 missed.
export const maxDuration = 60;

async function handle(request: Request) {
  if (!isAuthorizedCron(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const out: Record<string, unknown> = {};
  try {
    out.renewals = await runRenewalReminders({ deadline: started + 35_000 });
  } catch (error) {
    out.renewals = { error: error instanceof Error ? error.message : "failed" };
  }
  try {
    // Owners who opened checkout yesterday and never paid get one gentle email (see lib/abandoned-payment).
    out.paymentNudges = await runAbandonedPaymentNudges({ deadline: started + 50_000 });
  } catch (error) {
    out.paymentNudges = { error: error instanceof Error ? error.message : "failed" };
  }
  try {
    out.digest = await runAdminDigest({ trigger: "cron" });
  } catch (error) {
    out.digest = { error: error instanceof Error ? error.message : "failed" };
  }
  return Response.json(out);
}

export const GET = handle;
export const POST = handle;
