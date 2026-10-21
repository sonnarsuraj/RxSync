"use client";

import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

/**
 * Always-visible checkout bar on a phone: how many lines, what is payable, and the Complete Sale button. It sits
 * just above the app's bottom navigation. On a bigger screen the payment panel carries the same button, so this is
 * phone-only (the parent hides it from `sm` up).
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
    <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-3.5 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md sm:hidden">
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
