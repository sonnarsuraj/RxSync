import { getTranslations } from "next-intl/server";
import { loadTodayMargin } from "@/lib/dashboard-today-margin";
import { formatCurrency } from "@/lib/utils";

/**
 * Today's estimated gross margin as a small chip on the phone counter card. Only rendered for roles that may see
 * purchase prices; shows nothing rather than a flattering number when a sold batch has no recorded cost.
 */
export async function DashboardMarginChip({ storeId, startOfTodayISO }: { storeId: number; startOfTodayISO: string }) {
  const margin = await loadTodayMargin(storeId, startOfTodayISO);
  if (!margin) return null;
  const t = await getTranslations("DashboardHome");
  return (
    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium tabular-nums text-muted-foreground">
      {t("margin", { pct: margin.pct, amount: formatCurrency(margin.profit) })}
    </span>
  );
}
