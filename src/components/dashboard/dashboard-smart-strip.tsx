"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, PackageCheck, ShieldAlert, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import type { RxAudit } from "@/lib/dashboard-desktop";
import { cn } from "@/lib/utils";
import { BottomSheet } from "./bottom-sheet";

/**
 * Two thumb-sized checks for the phone: how complete the prescription register is (tap for the bills missing doctor
 * details) and how many batches are still inside the distributor return window. Phone-only; the desktop dashboard has
 * its own versions in app/dashboard/components.
 */
export function DashboardSmartStrip({ rxAudit, returnWindowCount }: { rxAudit: RxAudit; returnWindowCount: number }) {
  const t = useTranslations("DashboardDesktop");
  const [open, setOpen] = useState(false);
  const good = rxAudit.pct === null || rxAudit.pct === 100;

  const showRx = rxAudit.total > 0;
  const showReturns = returnWindowCount > 0;
  if (!showRx && !showReturns) return null;

  return (
    <>
      <div className={cn("grid gap-2.5", showRx && showReturns ? "grid-cols-2" : "grid-cols-1")}>
        {showRx ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={cn(
              "flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors active:scale-[0.98]",
              good ? "border-primary/25 bg-primary/5" : "border-amber-200 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10",
            )}
          >
            {good ? <ShieldCheck className="size-5 shrink-0 text-primary" strokeWidth={1.75} /> : <ShieldAlert className="size-5 shrink-0 text-amber-600" strokeWidth={1.75} />}
            <span className="min-w-0 leading-tight">
              <span className="block text-xs font-semibold">{rxAudit.pct === null ? t("rxPillNone") : t("rxPill", { pct: rxAudit.pct })}</span>
              <span className="line-clamp-2 text-[0.6875rem] text-muted-foreground">
                {rxAudit.missing.length > 0 ? t("rxSomeMissing", { missing: rxAudit.missing.length, total: rxAudit.total }) : t("rxNoDoctorShort")}
              </span>
            </span>
          </button>
        ) : null}

        {showReturns ? (
          <Link
            href="/dashboard/reports?tab=expiring"
            className="flex min-h-14 items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2 transition-colors active:scale-[0.98]"
          >
            <PackageCheck className="size-5 shrink-0 text-primary" strokeWidth={1.75} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-xs font-semibold">{t("tabReturns")}</span>
              <span className="line-clamp-2 text-[0.6875rem] text-muted-foreground">{returnWindowCount} · {t("returnsShort")}</span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
          </Link>
        ) : null}
      </div>

      <BottomSheet open={open} onOpenChange={setOpen} title={t("rxTitle")} description={t("rxIntro")}>
        {rxAudit.total === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("rxNoBills")}</p>
        ) : rxAudit.missing.length === 0 ? (
          <p className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-3 text-sm font-semibold text-primary">
            {t("rxAllComplete", { count: rxAudit.total })}
          </p>
        ) : (
          <>
            <ul className="rounded-xl border border-border">
              {rxAudit.missing.slice(0, 10).map((bill) => (
                <li key={bill.id} className="flex items-center justify-between gap-3 border-t border-border px-3 py-2.5 first:border-t-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold tabular-nums">{bill.sale_number}</p>
                    <p className="text-xs text-muted-foreground">
                      {rxAudit.dates[bill.id]} · {[bill.noDoctor ? t("rxNoDoctor") : null, bill.noRegNo ? t("rxNoRegNo") : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Link href={`/dashboard/sales/${bill.id}/invoice`} className="shrink-0 text-xs font-semibold text-primary">
                    {t("rxOpenBill")}
                  </Link>
                </li>
              ))}
            </ul>
            {rxAudit.missing.length > 10 ? <p className="text-xs text-muted-foreground">{t("rxMore", { count: rxAudit.missing.length - 10 })}</p> : null}
            {rxAudit.capped ? <p className="text-xs text-muted-foreground">{t("rxCapped", { count: rxAudit.total })}</p> : null}
          </>
        )}
      </BottomSheet>
    </>
  );
}
