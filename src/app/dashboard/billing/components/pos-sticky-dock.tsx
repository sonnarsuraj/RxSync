"use client";

import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

/**
 * Always-visible checkout bar on phones and upright tablets: how many lines, what is payable, and the Complete Sale button. On a
 * phone it sits above the app's bottom navigation; on a tablet at the bottom edge, beside the 64px icon sidebar. From
 * `lg` (tablet sideways, laptop) the payment panel is next to the cart, so it is hidden.
 */
export function PosStickyDock({
  itemCount,
  total,
  disabled,
  pending,
  blockedReason,
  onCheckout,
}: {
  itemCount: number;
  total: number;
  disabled: boolean;
  pending: boolean;
  /** Why the button is off, shown in place of the item count (e.g. udhaar without a customer). */
  blockedReason?: string | null;
  onCheckout: () => void;
}) {
  const t = useTranslations("BillingPos");
  const tb = useTranslations("Billing");
  return (
    <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-3.5 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md sm:bottom-0 sm:left-16 sm:z-30 sm:px-5 sm:pb-[calc(0.625rem+env(safe-area-inset-bottom))] lg:hidden print:hidden">
      <div className="min-w-0">
        <p className={blockedReason ? "truncate text-[0.6875rem] font-medium text-destructive" : "truncate text-[0.6875rem] text-muted-foreground"}>
          {blockedReason ?? t("dockMeta", { count: itemCount })}
        </p>
        <p className="truncate text-2xl font-semibold tabular-nums leading-tight">{formatCurrency(total)}</p>
      </div>
      <Button
        type="button"
        disabled={disabled || pending}
        loading={pending}
        onClick={onCheckout}
        className="h-12 shrink-0 gap-1.5 rounded-xl px-5 text-sm font-semibold"
      >
        <Zap className="h-4 w-4" strokeWidth={1.75} />
        {pending ? tb("processing") : tb("completeSale")}
      </Button>
    </div>
  );
}
