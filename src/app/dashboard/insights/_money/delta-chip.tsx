import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { useTranslations } from "next-intl";
import { pctChange } from "@/lib/month-utils";
import { cn } from "@/lib/utils";

/**
 * "+12.5%" / "-4%" chip comparing a figure with the previous period. `goodWhenUp` flips the colours for costs
 * (spending going up is amber, not green). No chip text when there is nothing to compare against.
 */
export function DeltaChip({ cur, prev, goodWhenUp = true, className }: { cur: number; prev: number; goodWhenUp?: boolean; className?: string }) {
  const t = useTranslations("MoneyInsights");
  const pct = pctChange(cur, prev);
  if (pct === null) {
    return (
      <span className={cn("inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-muted px-1.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground", className)}>
        {cur === prev ? <Minus className="size-3" aria-hidden /> : null}
        {cur === prev ? t("noChange") : t("noBase")}
      </span>
    );
  }
  const up = pct > 0;
  const flat = pct === 0;
  const good = flat ? null : up === goodWhenUp;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[0.6875rem] font-medium tabular-nums",
        good === null && "bg-muted text-muted-foreground",
        good === true && "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
        good === false && "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {Math.abs(pct)}%
      <span className="sr-only">{up ? t("up") : flat ? t("noChange") : t("down")}</span>
    </span>
  );
}
