"use client";

import { AlertTriangle, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { BottomSheet } from "@/components/dashboard/bottom-sheet";
import { cn } from "@/lib/utils";
import { daysUntil, expiryState } from "./billing-helpers";
import type { BatchOption, CartItem } from "./billing-types";

/**
 * Pick which physical batch a bill line is dispensed from. The list is every in-date batch with stock, earliest
 * expiry first (FEFO), so the first row is what billing picks by default.
 */
export function BatchSwitcherSheet({
  item,
  options,
  todayYmd,
  onOpenChange,
  onSelect,
}: {
  /** The cart line being changed; the sheet is open while this is set. */
  item: CartItem | null;
  /** undefined while still loading. */
  options: BatchOption[] | undefined;
  todayYmd: string;
  onOpenChange: (open: boolean) => void;
  onSelect: (batchId: number) => void;
}) {
  const t = useTranslations("BillingPos");
  return (
    <BottomSheet
      open={item !== null}
      onOpenChange={onOpenChange}
      title={t("batchSheetTitle")}
      description={
        item
          ? `${t("batchSheetIntro", { name: item.medicineName })}${item.rackLocation ? ` ${t("rackLabel", { rack: item.rackLocation })}.` : ""}`
          : undefined
      }
    >
      {item === null ? null : options === undefined ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("loading")}</p>
      ) : options.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("batchNone")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {options.map((b) => {
            const days = daysUntil(b.expiry_date, todayYmd);
            const state = expiryState(days);
            const selected = b.id === item.batchId;
            return (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(b.id);
                    onOpenChange(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors active:scale-[0.99]",
                    selected ? "border-primary bg-primary/5" : "border-border bg-background hover:bg-muted",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-sm font-medium">{b.batch_no || t("batchNoNumber")}</span>
                    <span
                      className={cn(
                        "mt-0.5 flex items-center gap-1 text-xs tabular-nums",
                        state === "urgent" ? "text-destructive" : state === "soon" ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {state === "urgent" || state === "soon" ? <AlertTriangle className="h-3 w-3" strokeWidth={1.75} /> : null}
                      {t("batchExpiry", { date: b.expiry_date })}
                      {state === "urgent" || state === "soon" ? ` · ${t("nearExpiry", { days })}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-right text-sm font-medium tabular-nums">
                      {b.quantity_on_hand} <span className="text-xs font-normal text-muted-foreground">{item.unitLabel}</span>
                    </span>
                    {selected ? <Check className="h-4 w-4 text-primary" strokeWidth={2} /> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </BottomSheet>
  );
}
