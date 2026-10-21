"use client";

import Link from "next/link";
import { Banknote, Plus, ShieldCheck, Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { cn } from "@/lib/utils";

/**
 * Greeting plus every day-to-day action in one place. The secondary actions live here, not in the page header, so the
 * header keeps its breathing room on a 1366px laptop.
 */
export function GreetingActionDeck({
  greeting,
  userName,
  storeName,
  canEdit,
  rxPct,
  onOpenRx,
  onOpenDrawer,
}: {
  greeting: string;
  userName: string;
  storeName: string;
  canEdit: boolean;
  /** Share of recent prescription bills with doctor details, or null when there were none. */
  rxPct: number | null;
  onOpenRx: () => void;
  onOpenDrawer: () => void;
}) {
  const t = useTranslations("DashboardDesktop");
  const rxGood = rxPct === null || rxPct === 100;

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{greeting}</span>
        <h2 className="truncate font-heading text-2xl font-bold tracking-tight">{userName || storeName}</h2>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenRx}
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors",
            rxGood
              ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
              : "border-amber-200 bg-amber-100 text-amber-800 hover:brightness-95 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
          )}
        >
          <ShieldCheck className="size-3.5" strokeWidth={2} />
          {rxPct === null ? t("rxPillNone") : t("rxPill", { pct: rxPct })}
        </button>

        {canEdit ? (
          <>
            <MedicineFormDialog
              trigger={
                <Button variant="outline">
                  <Plus /> {t("addMedicine")}
                </Button>
              }
            />
            <Button variant="outline" render={<Link href="/dashboard/purchases/new" />} nativeButton={false}>
              <Truck /> {t("recordPurchase")}
            </Button>
          </>
        ) : null}

        <Button variant="outline" onClick={onOpenDrawer}>
          <Banknote /> {t("settleDrawer")}
        </Button>

        <Button render={<Link href="/dashboard/billing" />} nativeButton={false}>
          <Plus /> {t("newSale")}
        </Button>
      </div>
    </div>
  );
}
