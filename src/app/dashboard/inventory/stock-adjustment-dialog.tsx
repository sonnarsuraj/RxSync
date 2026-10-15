"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { adjustStock } from "@/lib/actions/stock-adjustments";
import { createClient } from "@/lib/supabase/client";

const NEW_BATCH_VALUE = "__new__";

const ADD_REASONS = ["opening_stock", "found", "correction", "other"] as const;
const REMOVE_REASONS = ["damaged", "expired", "lost", "correction", "other"] as const;

type Batch = { id: number; batch_no: string; expiry_date: string; quantity_on_hand: number };

export function StockAdjustmentDialog({
  medicineId,
  medicineName,
  unitLabel,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  medicineId: number;
  medicineName: string;
  unitLabel: string;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("Inventory");
  const tCommon = useTranslations("Common");
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [batchId, setBatchId] = useState<string>("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<string>(ADD_REASONS[0]);
  const [note, setNote] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [mrp, setMrp] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Fetch-on-open must live in an effect watching `open`, not in the
  // Dialog's onOpenChange callback — that callback only fires for
  // interactions Base UI itself initiates (Escape, backdrop click, an
  // internal trigger). This dialog is opened externally (a row-actions
  // dropdown flipping the `open` prop), so onOpenChange never fires and a
  // fetch placed there never runs.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("medicine_batches")
      .select("id, batch_no, expiry_date, quantity_on_hand")
      .eq("medicine_id", medicineId)
      .order("expiry_date")
      .then(({ data }) => {
        if (!cancelled) setBatches(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, medicineId]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setBatchId("");
      setQuantity("");
      setNote("");
      setBatchNo("");
      setExpiryDate("");
      setMrp("");
      setPurchasePrice("");
      setError(null);
      setDirection("add");
      setReason(ADD_REASONS[0]);
      // Force a refetch next open — quantities may have changed since
      // (e.g. this same adjustment, or a sale/purchase elsewhere).
      setBatches(null);
    }
  }

  function handleDirectionChange(next: "add" | "remove") {
    setDirection(next);
    setReason(next === "add" ? ADD_REASONS[0] : REMOVE_REASONS[0]);
    if (next === "remove" && batchId === NEW_BATCH_VALUE) setBatchId("");
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      setError("errorQuantityRequired");
      return;
    }

    const isNewBatch = batchId === NEW_BATCH_VALUE;
    if (!batchId) {
      setError("errorSelectBatch");
      return;
    }
    if (isNewBatch && (!batchNo.trim() || !expiryDate)) {
      setError("errorNewBatchDetailsRequired");
      return;
    }

    startTransition(async () => {
      const result = await adjustStock({
        medicineId,
        batchId: isNewBatch ? null : Number(batchId),
        quantityDelta: direction === "add" ? qty : -qty,
        reason: reason as (typeof ADD_REASONS)[number] | (typeof REMOVE_REASONS)[number],
        note: note.trim() || undefined,
        batchNo: isNewBatch ? batchNo.trim() : undefined,
        expiryDate: isNewBatch ? expiryDate : undefined,
        mrp: isNewBatch ? Number(mrp) || 0 : 0,
        purchasePrice: isNewBatch ? Number(purchasePrice) || 0 : 0,
      });

      if (result.error) {
        if (result.error === "insufficientStock") {
          toast.error(t("errorInsufficientStock"));
        } else {
          toast.error(t("errorAdjustStockFailed"));
        }
        return;
      }

      toast.success(t("stockAdjusted"));
      handleOpenChange(false);
    });
  }

  const reasonOptions = direction === "add" ? ADD_REASONS : REMOVE_REASONS;

  const mrpNum = Number(mrp);
  const purchasePriceNum = Number(purchasePrice);
  const marginHint =
    mrpNum > 0 && purchasePriceNum > 0
      ? purchasePriceNum > mrpNum
        ? { isNegative: true as const, percent: 0 }
        : { isNegative: false as const, percent: Math.round(((mrpNum - purchasePriceNum) / mrpNum) * 1000) / 10 }
      : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[90dvh] w-[95vw] sm:max-w-xl p-0 gap-0 overflow-hidden">
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{t("adjustStockTitle")}</DialogTitle>
              <DialogDescription>{medicineName}</DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex gap-2">
              <Button
                type="button"
                variant={direction === "add" ? "default" : "outline"}
                className="flex-1"
                onClick={() => handleDirectionChange("add")}
              >
                {t("addStock")}
              </Button>
              <Button
                type="button"
                variant={direction === "remove" ? "default" : "outline"}
                className="flex-1"
                onClick={() => handleDirectionChange("remove")}
              >
                {t("removeStock")}
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              <Label>{t("batchNo")}</Label>
              <Select value={batchId} onValueChange={(value) => setBatchId(value ?? "")}>
                <SelectTrigger>
                  <SelectValue placeholder={t("selectBatch")}>
                    {(value: string | null) =>
                      value === NEW_BATCH_VALUE
                        ? t("newBatch")
                        : (batches?.find((b) => String(b.id) === value)
                            ? `${batches.find((b) => String(b.id) === value)!.batch_no} (${
                                batches.find((b) => String(b.id) === value)!.quantity_on_hand
                              } ${unitLabel})`
                            : t("selectBatch"))
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {direction === "add" ? (
                    <>
                      <SelectItem value={NEW_BATCH_VALUE} className="font-medium text-primary">
                        {t("newBatch")}
                      </SelectItem>
                      {batches && batches.length > 0 ? <SelectSeparator /> : null}
                    </>
                  ) : null}
                  {(batches ?? []).map((batch) => (
                    <SelectItem key={batch.id} value={String(batch.id)}>
                      {batch.batch_no} ({batch.quantity_on_hand} {unitLabel})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {batchId === NEW_BATCH_VALUE ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="newBatchNo">{t("batchNo")}</Label>
                  <Input id="newBatchNo" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="newExpiryDate">{t("expiryDate")}</Label>
                  <Input
                    id="newExpiryDate"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="newMrp">{t("mrp")}</Label>
                  <Input
                    id="newMrp"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={mrp}
                    onChange={(e) => setMrp(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="newPurchasePrice">{t("purchaseRate")}</Label>
                  <Input
                    id="newPurchasePrice"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                  />
                </div>
                {marginHint ? (
                  <p className={`col-span-1 sm:col-span-2 text-xs ${marginHint.isNegative ? "text-destructive" : "text-muted-foreground"}`}>
                    {marginHint.isNegative ? t("purchaseRateAboveMrp") : t("marginHint", { percent: marginHint.percent })}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="quantity">
                  {t("quantity")} ({unitLabel})
                </Label>
                <Input
                  id="quantity"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>{t("reason")}</Label>
                <Select value={reason} onValueChange={(value) => setReason(value ?? reasonOptions[0])}>
                  <SelectTrigger>
                    <SelectValue>{(value: string | null) => (value ? t(`reason_${value}`) : t("reason"))}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {reasonOptions.map((r) => (
                      <SelectItem key={r} value={r}>
                        {t(`reason_${r}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="note">{t("note")}</Label>
              <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
            </div>

            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {t(error)}
              </p>
            ) : null}
          </div>

          {/* Sticky Footer */}
          <DialogFooter className="p-4 sm:px-6 border-t border-border bg-card shrink-0 flex flex-row items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={isPending} loading={isPending}>
              {isPending ? tCommon("loading") : t("saveAdjustment")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
