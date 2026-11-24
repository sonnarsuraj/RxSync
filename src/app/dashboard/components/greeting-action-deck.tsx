"use client";

import { useState } from "react";
import Link from "next/link";
import { Banknote, Pause, Plus, ShieldAlert, ShieldCheck, Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { DashboardHeldBillsSheet } from "@/components/dashboard/dashboard-held-bills-sheet";
import { useHeldBills } from "@/components/dashboard/use-held-bills";
import { cn } from "@/lib/utils";

/**
 * Greeting plus every day-to-day action in one place. The secondary actions live here, not in the page header, so the
 * header keeps its breathing room on a 1366px laptop.
 */
export function GreetingActionDeck({
  storeId,
  greeting,
  userName,
  storeName,
  canEdit,
  rxPct,
  onOpenRx,
  onOpenDrawer,
  liveSlot,
}: {
  /** "Updated 10:42 AM" stamp beside the subtitle. */
  liveSlot?: React.ReactNode;
  storeId: number;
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
  const th = useTranslations("DashboardHome");
  const held = useHeldBills(storeId);
  const [heldOpen, setHeldOpen] = useState(false);
  const rxGood = rxPct === null || rxPct === 100;

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{greeting}</span>
        <h2 className="truncate font-heading text-2xl font-bold tracking-tight">{userName || storeName}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
          {liveSlot}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {held.length > 0 ? (
          <button
            type="button"
            onClick={() => setHeldOpen(true)}
            title={th("heldPillTitle")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-200 bg-amber-100 px-3 text-xs font-semibold text-amber-800 transition-colors hover:brightness-95 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300"
          >
            <Pause className="size-3.5" strokeWidth={2} />
            {th("heldPill", { count: held.length })}
          </button>
        ) : null}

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
          {rxGood ? <ShieldCheck className="size-3.5" strokeWidth={2} /> : <ShieldAlert className="size-3.5" strokeWidth={2} />}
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

      <DashboardHeldBillsSheet open={heldOpen} onOpenChange={setHeldOpen} bills={held} />
    </div>
  );
}
