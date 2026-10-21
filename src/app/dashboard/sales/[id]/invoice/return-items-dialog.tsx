"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatCurrency } from "@/lib/utils";
import { createSaleReturn } from "@/lib/actions/sale-returns";
import { returnRefundPreview, type ReturnBill, type ReturnLine } from "@/lib/sale-edit";
import { ReturnsDisplayChoiceDialog, type ReturnsDisplay } from "./returns-display";

type ReturnableItem = {
  saleItemId: number;
  medicineName: string;
  /** Units (paid + free) not yet returned. */
  returnable: number;
  line: ReturnLine;
};

const REASON_MAX = 300;

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function ReturnItemsDialog({
  saleId,
  items,
  bill,
  hasCustomer,
  returnsDisplay,
  canChooseDisplay,
  className,
  size = "default",
}: {
  saleId: number;
  items: ReturnableItem[];
  bill: ReturnBill;
  hasCustomer: boolean;
  /** How the printed invoice currently shows returns. */
  returnsDisplay: ReturnsDisplay;
  /** Owner/pharmacist/accountant: asked after saving how the invoice should show the return. */
  canChooseDisplay: boolean;
  className?: string;
  size?: "default" | "sm";
}) {
  const t = useTranslations("SaleReturn");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Always a whole number in 0..returnable — anything else is clamped as it's typed.
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [capped, setCapped] = useState<Record<number, boolean>>({});
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();
  const [choiceOpen, setChoiceOpen] = useState(false);

  const returnableItems = items.filter((item) => item.returnable > 0);

  function setQty(item: ReturnableItem, next: number) {
    const clamped = Math.min(Math.max(0, Math.trunc(next)), item.returnable);
    setQuantities((prev) => ({ ...prev, [item.saleItemId]: clamped }));
    setCapped((prev) => ({ ...prev, [item.saleItemId]: next > item.returnable }));
  }

  function handleTyped(item: ReturnableItem, raw: string) {
    const digits = raw.replace(/\D/g, "");
    setQty(item, digits === "" ? 0 : Number(digits.slice(0, 7)));
  }

  const refundFor = (item: ReturnableItem, qty: number) => returnRefundPreview(item.line, bill, qty);

  const selected = returnableItems
    .map((item) => ({ item, quantity: quantities[item.saleItemId] ?? 0 }))
    .filter((row) => row.quantity > 0);
  const totalUnits = selected.reduce((sum, row) => sum + row.quantity, 0);
  const totalRefund = round2(selected.reduce((sum, row) => sum + refundFor(row.item, row.quantity), 0));
  const canSubmit =
    selected.length > 0 &&
    selected.every((row) => Number.isInteger(row.quantity) && row.quantity <= row.item.returnable) &&
    reason.length <= REASON_MAX;

  function reset() {
    setQuantities({});
    setCapped({});
    setReason("");
  }

  function handleOpenChange(next: boolean) {
    if (isPending) return;
    setOpen(next);
    if (!next) reset();
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) {
      toast.error(t("pickOne"));
      return;
    }
    startTransition(async () => {
      const result = await createSaleReturn({
        saleId,
        items: selected.map((row) => ({ saleItemId: row.item.saleItemId, quantity: row.quantity })),
        reason: reason.trim() || undefined,
      });
      if (result.error) {
        if (result.error === "exceedsReturnable") {
          // Another device returned some units meanwhile — reload the real limits.
          toast.error(t("errors.exceedsReturnable"));
          reset();
          router.refresh();
        } else {
          toast.error(t("errors.saveFailed"));
        }
        return;
      }
      toast.success(t("success"));
      setOpen(false);
      reset();
      router.refresh();
      if (canChooseDisplay) setChoiceOpen(true);
    });
  }

  return (
    <>
    <ReturnsDisplayChoiceDialog
      key={String(choiceOpen)}
      saleId={saleId}
      open={choiceOpen}
      onOpenChange={setChoiceOpen}
      current={returnsDisplay}
    />
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size={size}
            className={cn("gap-2 shadow-xs", className)}
          >
            <RotateCcw className="h-4 w-4 shrink-0" /> {t("returnItems")}
          </Button>
        }
      />
      <DialogContent className="flex flex-col max-h-[90vh] w-[95vw] sm:max-w-xl md:max-w-2xl p-0 gap-0 overflow-hidden">
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{t("title")}</DialogTitle>
              <DialogDescription>{hasCustomer ? t("descriptionCustomer") : t("descriptionWalkIn")}</DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Items List */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {returnableItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("nothingLeft")}</p>
            ) : (
              <div className="flex flex-col gap-3">
                {returnableItems.map((item) => {
                  const qty = quantities[item.saleItemId] ?? 0;
                  return (
                    <div
                      key={item.saleItemId}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg border bg-muted/20",
                        qty > 0 ? "border-primary" : "border-border",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.medicineName}</p>
                        <p className="text-xs text-muted-foreground">
                          {t("returnable", { count: item.returnable })}
                          {qty > 0 ? ` · ${t("refundLine", { amount: formatCurrency(refundFor(item, qty)) })}` : ""}
                        </p>
                        {capped[item.saleItemId] ? (
                          <p className="text-xs font-medium text-destructive" role="alert">
                            {t("over", { count: item.returnable })}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9"
                          disabled={qty <= 0}
                          onClick={() => setQty(item, qty - 1)}
                          aria-label={t("less")}
                        >
                          <Minus className="h-4 w-4" />
                        </Button>
                        <Input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          aria-label={t("quantityFor", { name: item.medicineName })}
                          className="h-9 w-16 text-center"
                          value={qty === 0 ? "" : String(qty)}
                          placeholder="0"
                          onChange={(e) => handleTyped(item, e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9"
                          disabled={qty >= item.returnable}
                          onClick={() => setQty(item, qty + 1)}
                          aria-label={t("more")}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={qty === item.returnable}
                          onClick={() => setQty(item, item.returnable)}
                        >
                          {t("all")}
                        </Button>
                      </div>
                    </div>
                  );
                })}
                <div className="flex flex-col gap-2 pt-2">
                  <Label htmlFor={`return-reason-${saleId}`}>{t("reasonLabel")}</Label>
                  <Input
                    id={`return-reason-${saleId}`}
                    value={reason}
                    maxLength={REASON_MAX}
                    placeholder={t("reasonPlaceholder")}
                    onChange={(e) => setReason(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                {totalUnits > 0 ? (
                  <div className="flex items-center justify-between rounded-md border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-sm font-medium">
                    <span>{hasCustomer ? t("creditedToUdhaar") : t("giveBackCash")}</span>
                    <span>{formatCurrency(totalRefund)}</span>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-row items-center justify-end gap-2">
            <Button type="button" variant="outline" disabled={isPending} onClick={() => handleOpenChange(false)}>
              {t("cancel")}
            </Button>
            {returnableItems.length > 0 ? (
              <Button type="submit" disabled={isPending || !canSubmit} loading={isPending}>
                {isPending
                  ? t("saving")
                  : totalUnits > 0
                    ? t("save", { count: totalUnits, amount: formatCurrency(totalRefund) })
                    : t("saveEmpty")}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    </>
  );
}
