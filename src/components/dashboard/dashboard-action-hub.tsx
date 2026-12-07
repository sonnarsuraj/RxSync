"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Calculator, Camera, Package, Pause, Pill, Plus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { MedicineFormDialog } from "@/app/dashboard/inventory/medicine-form-dialog";
import { DashboardHeldBillsSheet } from "./dashboard-held-bills-sheet";
import { useHeldBills } from "./use-held-bills";

const secondaryClass =
  "flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.98]";

/**
 * The thumb-zone actions: one big "Start New Bill" (with a pill for bills parked at the counter) and two
 * secondary actions. Owners/pharmacists get Stock In + Add medicine; others get quick links to people instead.
 */
export function DashboardActionHub({ storeId, canEdit }: { storeId: number; canEdit: boolean }) {
  const t = useTranslations("DashboardHome");
  const held = useHeldBills(storeId);
  const [heldOpen, setHeldOpen] = useState(false);

  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-[2fr_1fr_1fr]">
      <div className="col-span-2 flex h-14 items-center overflow-hidden rounded-2xl bg-primary text-primary-foreground shadow-sm lg:col-span-1">
        <Link
          href="/dashboard/billing"
          className="flex h-full min-w-0 flex-1 items-center gap-3 px-3.5 transition-colors hover:bg-black/10 active:bg-black/15"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20">
            <Plus className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-medium">{t("startBill")}</span>
            <span className="block truncate text-[0.6875rem] text-primary-foreground/75">{t("startBillSub")}</span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2 pr-3.5">
          {held.length > 0 ? (
            <button
              type="button"
              onClick={() => setHeldOpen(true)}
              title={t("heldPillTitle")}
              className="flex items-center gap-1 rounded-full bg-warning px-2 py-1 text-[0.6875rem] font-medium text-white transition-opacity hover:opacity-90 active:scale-95"
            >
              <Pause className="h-3 w-3" strokeWidth={2} />
              {t("heldPill", { count: held.length })}
            </button>
          ) : null}
          <ArrowRight className="h-4 w-4 opacity-80" strokeWidth={1.75} />
        </div>
      </div>

      {canEdit ? (
        <>
          <div className="flex h-11 overflow-hidden rounded-xl border border-border bg-card text-sm font-medium text-foreground">
            <Link
              href="/dashboard/purchases/new"
              className="flex min-w-0 flex-1 items-center justify-center gap-2 transition-colors hover:bg-muted active:scale-[0.98]"
            >
              <Package className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">{t("stockIn")}</span>
            </Link>
            <Link
              href="/dashboard/purchases/new?scan=1"
              title={t("scanBill")}
              aria-label={t("scanBill")}
              className="flex w-11 shrink-0 items-center justify-center border-l border-border transition-colors hover:bg-muted active:scale-[0.98]"
            >
              <Camera className="h-4 w-4" strokeWidth={1.75} />
            </Link>
          </div>
          <MedicineFormDialog
            trigger={
              <button type="button" className={secondaryClass}>
                <Pill className="h-4 w-4" strokeWidth={1.75} />
                {t("addMedicine")}
              </button>
            }
          />
        </>
      ) : (
        <>
          <Link href="/dashboard/customers" className={secondaryClass}>
            <Users className="h-4 w-4" strokeWidth={1.75} />
            {t("customersLink")}
          </Link>
          <Link href="/dashboard/outstanding" className={secondaryClass}>
            <BookOpen className="h-4 w-4" strokeWidth={1.75} />
            {t("udhaarBook")}
          </Link>
        </>
      )}
      <Link
        href="/dashboard/accounts/cash-book"
        className="col-span-2 flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:col-span-3"
      >
        <Calculator className="h-3.5 w-3.5" strokeWidth={1.75} />
        {t("countGalla")}
      </Link>

      <DashboardHeldBillsSheet open={heldOpen} onOpenChange={setHeldOpen} bills={held} />
    </div>
  );
}
