import Link from "next/link";
import { Bell } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buildRefillList, todayKeyIST } from "@/lib/refill";
import { loadRefillLines } from "@/lib/refill-loader";
import { createClient } from "@/lib/supabase/server";

// The Refills page reads up to 25 pages of bill lines; the dashboard stops earlier so opening it stays cheap.
// A very busy store may therefore see a slightly lower number here than on the Refills page.
const DASHBOARD_MAX_PAGES = 10;

/**
 * "N refills due now": customers who buy the same medicine on a regular cycle and are due again, from the same
 * rule as the Refills page. Streams in after the rest of the dashboard and renders nothing when none are due or the
 * bills could not be read (the Refills page reports that case properly).
 */
export async function DashboardRefillStrip({ storeId }: { storeId: number }) {
  const supabase = await createClient();
  const { lines, failed } = await loadRefillLines(supabase, storeId, DASHBOARD_MAX_PAGES);
  if (failed) return null;
  const due = buildRefillList(lines, todayKeyIST()).filter((c) => c.bucket === "dueNow").length;
  if (due === 0) return null;

  const t = await getTranslations("DashboardHome");
  return (
    <Link
      href="/dashboard/refills"
      className="flex items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 transition-colors hover:bg-primary/10"
    >
      <span className="flex min-w-0 items-center gap-3">
        <Bell className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-medium">{t("refillsDue", { count: due })}</span>
          <span className="block truncate text-xs text-muted-foreground">{t("refillsSub")}</span>
        </span>
      </span>
      <span className="shrink-0 text-xs font-medium text-primary">{t("refillsAction")}</span>
    </Link>
  );
}
