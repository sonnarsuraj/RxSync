"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { BottomSheet } from "./bottom-sheet";
import type { HeldBillSummary } from "./use-held-bills";

function parkedTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Bills parked at the counter (Hold in Billing). Resume opens Billing with that cart restored. */
export function DashboardHeldBillsSheet({
  open,
  onOpenChange,
  bills,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bills: HeldBillSummary[];
}) {
  const t = useTranslations("DashboardHome");
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t("heldTitle", { count: bills.length })} description={t("heldIntro")}>
      {bills.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t("heldEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {bills.map((bill) => (
            <li key={bill.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{bill.label || t("walkIn")}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {t("heldItems", { count: bill.itemCount })}
                  {bill.names.length > 0 ? ` (${bill.names.slice(0, 3).join(", ")}${bill.names.length > 3 ? "…" : ""})` : ""}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {formatCurrency(bill.total)}
                  {bill.heldAt ? ` · ${t("heldParked", { time: parkedTime(bill.heldAt) })}` : ""}
                </p>
              </div>
              <Button
                size="sm"
                render={<Link href={`/dashboard/billing?resume=${encodeURIComponent(bill.id)}`} />}
                nativeButton={false}
                onClick={() => onOpenChange(false)}
              >
                {t("resume")} ›
              </Button>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}
