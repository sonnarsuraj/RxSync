import { getTranslations } from "next-intl/server";
import { MetricCard } from "@/components/metric-card";
import { formatCurrency } from "@/lib/utils";
import { monthLabel } from "@/lib/month-utils";
import type { MonthReview } from "@/lib/month-review";

/**
 * The owner's month so far: sales (against the same stretch of last month), bills and days billed, udhaar collected and
 * new customers. Plain numbers, no scoring; the point is that the value of keeping the books here is visible.
 *   <MonthReviewCard review={review} />   (server component)
 */
export async function MonthReviewCard({ review }: { review: MonthReview }) {
  const t = await getTranslations("MonthReview");
  const hasBills = review.bills > 0;
  const change = review.changePct;

  return (
    <section aria-labelledby="month-review-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="month-review-title" className="font-heading text-base font-bold tracking-tight">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("period", { month: monthLabel(review.monthKey), days: review.elapsedDays })}</p>
      </div>

      {hasBills ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              hintOnMobile
              label={t("sales")}
              value={formatCurrency(review.sales)}
              hint={change === null ? t("noCompare") : t(change >= 0 ? "vsUp" : "vsDown", { pct: Math.abs(change) })}
              tone={change !== null && change >= 0 ? "success" : "default"}
              className="tabular-nums"
            />
            <MetricCard hintOnMobile label={t("bills")} value={review.bills} hint={t("daysBilled", { days: review.daysBilled, elapsed: review.elapsedDays })} className="tabular-nums" />
            <MetricCard hintOnMobile label={t("udhaar")} value={formatCurrency(review.udhaarCollected)} hint={t("udhaarHint")} className="tabular-nums" />
            <MetricCard hintOnMobile label={t("newCustomers")} value={review.newCustomers} hint={t("newCustomersHint")} className="tabular-nums" />
          </div>
          {change !== null ? <p className="-mt-1 text-xs text-muted-foreground">{t("compareNote")}</p> : null}
        </>
      ) : (
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </section>
  );
}
