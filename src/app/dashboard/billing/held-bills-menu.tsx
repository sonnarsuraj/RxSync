"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Layers, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatCurrency } from "@/lib/utils";

export type HeldBillSummary = {
  id: string;
  label: string;
  heldAt: string;
  itemCount: number;
  total: number;
};

/**
 * Parked bills for this counter. Lives in localStorage (per device), not the
 * DB — a held bill reserves no stock and isn't a sale yet; create_sale
 * re-validates stock/price/expiry the moment it's actually checked out.
 */
export function HeldBillsMenu({
  bills,
  onResume,
  onDiscard,
}: {
  bills: HeldBillSummary[];
  onResume: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  const t = useTranslations("Corrections");
  const [open, setOpen] = useState(false);

  if (bills.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="h-10 gap-1.5 text-xs font-semibold"
            title={t("heldBills")}
          />
        }
      >
        <Layers className="h-3.5 w-3.5" />
        <span>{t("heldBills")}</span>
        <span className="rounded-full bg-primary px-1.5 text-[0.625rem] text-primary-foreground">{bills.length}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <p className="px-2 pb-2 pt-1 text-xs text-muted-foreground">{t("heldBillsHint")}</p>
        <div className="flex flex-col gap-1">
          {bills.map((bill) => (
            <div key={bill.id} className="flex items-center gap-1 rounded-md hover:bg-muted/60">
              <button
                type="button"
                onClick={() => {
                  onResume(bill.id);
                  setOpen(false);
                }}
                className="flex min-w-0 flex-1 flex-col items-start px-2 py-1.5 text-left"
              >
                <span className="w-full truncate text-sm font-medium">{bill.label}</span>
                <span className="text-[0.6875rem] text-muted-foreground">
                  {t("heldBillMeta", { count: bill.itemCount })} · {formatCurrency(bill.total)} ·{" "}
                  {new Date(bill.heldAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                title={t("discardHeldBill")}
                onClick={() => onDiscard(bill.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
