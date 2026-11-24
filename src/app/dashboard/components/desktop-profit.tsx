import { getTranslations } from "next-intl/server";
import { TrendingDown, TrendingUp } from "lucide-react";
import { loadTodayMargin } from "@/lib/dashboard-today-margin";
import { cn, formatCurrency } from "@/lib/utils";

/**
 * Today's profit under the sales figure on the desktop KPI card: "₹3,100 profit · 16.8%". Streams in after the card
 * (Suspense), and renders nothing when there is no honest number (see loadTodayMargin). Only mounted for roles that
 * may see purchase prices.
 */
export async function DesktopProfitLine({ storeId, startOfTodayISO }: { storeId: number; startOfTodayISO: string }) {
  const margin = await loadTodayMargin(storeId, startOfTodayISO);
  if (!margin) return null;
  const t = await getTranslations("DashboardDesktop");
  const loss = margin.profit < 0;
  const Icon = loss ? TrendingDown : TrendingUp;
  return (
    <p
      className={cn(
        "rx-fade rx-play inline-flex w-fit items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
        loss ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
      )}
      title={t("profitHint")}
    >
      <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      {t(loss ? "lossLine" : "profitLine", { amount: formatCurrency(Math.abs(margin.profit)), pct: margin.pct })}
    </p>
  );
}
