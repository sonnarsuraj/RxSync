import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarX2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatCurrency } from "@/lib/utils";

export type ExpiredShelf = {
  /** In-stock batches past their expiry (India day). */
  batches: number;
  units: number;
  /** Stock value at cost, or null when the role may not see cost (or a batch has none recorded). */
  value: number | null;
  /** The most overdue few, for the preview chips. */
  items: { batchId: number; name: string; batchNo: string | null; daysAgo: number }[];
};

/**
 * Expired stock still on the shelf: the one alert that outranks everything else on the dashboard (selling it is an
 * offence, and the database already refuses to bill it). Red, above the amber "needs attention" line, with the most
 * overdue batches named so they can be pulled without opening a report. Shared by the phone and desktop dashboards;
 * stacks on narrow screens, one row on wide ones.
 */
export function ExpiredShelfAlert({ data, canRecordDisposal }: { data: ExpiredShelf; canRecordDisposal: boolean }) {
  const t = useTranslations("ExpiredShelf");
  if (data.batches <= 0) return null;
  const more = data.batches - data.items.length;

  return (
    <section
      aria-label={t("title", { count: data.batches })}
      className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-4"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <CalendarX2 className="size-[1.125rem]" strokeWidth={2} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-destructive">{t("title", { count: data.batches })}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {data.value !== null
              ? t("detail", { units: data.units, value: formatCurrency(data.value) })
              : t("detailNoValue", { units: data.units })}
            <span className="hidden sm:inline"> · {t("hint")}</span>
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {data.items.map((item) => (
              <li
                key={item.batchId}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-destructive/20 bg-card px-2 py-0.5 text-[0.6875rem]"
              >
                <span className="truncate font-medium">{item.name}</span>
                {item.batchNo ? <span className="shrink-0 text-muted-foreground">· {item.batchNo}</span> : null}
                <span className="shrink-0 font-semibold text-destructive tabular-nums">{t("daysAgo", { days: item.daysAgo })}</span>
              </li>
            ))}
            {more > 0 ? (
              <li className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                {t("more", { count: more })}
              </li>
            ) : null}
          </ul>
        </div>
      </div>

      <div className={cn("grid gap-2 sm:flex sm:shrink-0", canRecordDisposal ? "grid-cols-2" : "grid-cols-1")}>
        <Button size="sm" variant="outline" render={<Link href="/dashboard/reports?tab=expiring" />} nativeButton={false} className="bg-card">
          {t("seeBatches")}
        </Button>
        {canRecordDisposal ? (
          <Button size="sm" variant="destructive" render={<Link href="/dashboard/compliance/disposal" />} nativeButton={false}>
            {t("recordDisposal")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
