"use client";

import Link from "next/link";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RxAudit } from "@/lib/dashboard-desktop";

export type { RxAudit };

/**
 * Prescription register check: of the last 90 days' prescription bills, how many carry the doctor's name and
 * registration number (the details Schedule H/H1 records need) and which ones don't. It reads what billing stored, so
 * it is a completeness check on the bills, not a statutory certificate.
 */
export function H1AuditModal({ open, onOpenChange, audit }: { open: boolean; onOpenChange: (open: boolean) => void; audit: RxAudit }) {
  const t = useTranslations("DashboardDesktop");
  const allGood = audit.total > 0 && audit.missing.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("rxTitle")}</DialogTitle>
          <DialogDescription>{t("rxIntro")}</DialogDescription>
        </DialogHeader>

        {audit.total === 0 ? (
          <p className="rounded-xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">{t("rxNoBills")}</p>
        ) : (
          <>
            <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${allGood ? "border-primary/30 bg-primary/10 text-primary" : "border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300"}`}>
              {allGood ? <CheckCircle2 className="size-5 shrink-0" /> : <ShieldAlert className="size-5 shrink-0" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold tabular-nums">
                  {allGood ? t("rxAllComplete", { count: audit.total }) : t("rxSomeMissing", { missing: audit.missing.length, total: audit.total })}
                </p>
                {audit.capped ? <p className="text-xs opacity-80">{t("rxCapped", { count: audit.total })}</p> : null}
              </div>
            </div>

            {audit.missing.length > 0 ? (
              <ul className="max-h-[40dvh] overflow-y-auto rounded-xl border border-border">
                {audit.missing.slice(0, 12).map((bill) => (
                  <li key={bill.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5 first:border-t-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold tabular-nums">{bill.sale_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {audit.dates[bill.id]} · {[bill.noDoctor ? t("rxNoDoctor") : null, bill.noRegNo ? t("rxNoRegNo") : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <Link
                      href={`/dashboard/sales/${bill.id}/invoice`}
                      target="_blank"
                      className="shrink-0 whitespace-nowrap text-xs font-semibold text-primary hover:underline"
                    >
                      {t("rxOpenBill")}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
              {audit.missing.length > 12 ? <span>{t("rxMore", { count: audit.missing.length - 12 })}</span> : <span />}
              <Link
                href="/dashboard/compliance"
                onClick={() => onOpenChange(false)}
                className="font-semibold text-primary hover:underline"
              >
                {t("openCompliance")}
              </Link>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
