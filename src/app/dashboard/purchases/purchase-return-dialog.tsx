"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { createPurchaseReturn } from "@/lib/actions/purchase-returns";

type ReturnableItem = {
  purchaseItemId: number;
  medicineName: string;
  returnable: number;
};

export function PurchaseReturnDialog({
  purchaseId,
  open,
  onOpenChange,
  initialQuantity,
}: {
  purchaseId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Pre-fills one line's return quantity — used by the Reports Expiring tab
  // to carry an expiring batch's quantity straight into this dialog. Capped
  // against the item's real `returnable` once items load, since this is a
  // best-guess link (see reports/page.tsx), not a guaranteed-exact one.
  initialQuantity?: { purchaseItemId: number; quantity: number };
}) {
  const t = useTranslations("Purchases");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const [items, setItems] = useState<ReturnableItem[] | null>(null);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [reason, setReason] = useState("");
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
    (async () => {
      const { data: purchaseItems } = await supabase
        .from("purchase_items")
        .select("id, quantity, free_quantity, medicines(name)")
        .eq("purchase_id", purchaseId)
        .returns<{ id: number; quantity: number; free_quantity: number; medicines: { name: string } | null }[]>();

      const ids = (purchaseItems ?? []).map((i) => i.id);
      const { data: returnedRows } = await supabase
        .from("purchase_return_items")
        .select("purchase_item_id, quantity")
        .in("purchase_item_id", ids.length > 0 ? ids : [-1]);

      const returnedByItem = new Map<number, number>();
      for (const row of returnedRows ?? []) {
        returnedByItem.set(row.purchase_item_id, (returnedByItem.get(row.purchase_item_id) ?? 0) + row.quantity);
      }

      if (cancelled) return;
      const loadedItems = (purchaseItems ?? []).map((item) => ({
        purchaseItemId: item.id,
        medicineName: item.medicines?.name ?? "—",
        returnable: item.quantity + item.free_quantity - (returnedByItem.get(item.id) ?? 0),
      }));
      setItems(loadedItems);

      if (initialQuantity) {
        const target = loadedItems.find((item) => item.purchaseItemId === initialQuantity.purchaseItemId);
        if (target && target.returnable > 0) {
          setQuantities((prev) => ({
            ...prev,
            [target.purchaseItemId]: String(Math.min(initialQuantity.quantity, target.returnable)),
          }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialQuantity is a fresh object per parent render; keying off purchaseId/open (the actual open-trigger) avoids re-running this fetch on every parent re-render.
  }, [open, purchaseId]);

  function handleOpenChange(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setQuantities({});
      setReason("");
      setError(null);
      // Force a refetch next open — returnable quantities may have changed.
      setItems(null);
    }
  }

  const returnableItems = (items ?? []).filter((item) => item.returnable > 0);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const toReturn = returnableItems
      .map((item) => ({ purchaseItemId: item.purchaseItemId, quantity: Number(quantities[item.purchaseItemId]) || 0 }))
      .filter((item) => item.quantity > 0);

    if (toReturn.length === 0) {
      setError("errorSelectReturnQuantity");
      return;
    }

    startTransition(async () => {
      const result = await createPurchaseReturn({ purchaseId, items: toReturn, reason: reason.trim() || undefined });
      if (result.error) {
        if (result.error === "exceedsReturnable") {
          toast.error(t("errorExceedsReturnable"));
        } else if (result.error === "insufficientStock") {
          toast.error(t("errorInsufficientStockForReturn"));
        } else {
          toast.error(t("errorSaveFailed"));
        }
        return;
      }
      toast.success(t("returnSaved"));
      handleOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex flex-col max-h-[90vh] w-[95vw] sm:max-w-xl md:max-w-2xl p-0 gap-0 overflow-hidden">
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Fixed Header */}
          <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
            <DialogHeader>
              <DialogTitle>{t("returnToStockist")}</DialogTitle>
              <DialogDescription>{t("returnToStockistDescription")}</DialogDescription>
            </DialogHeader>
          </div>

          {/* Scrollable Items List */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {items === null ? (
              <p className="text-sm text-muted-foreground">{tCommon("loading")}</p>
            ) : returnableItems.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("nothingReturnable")}</p>
            ) : (
              <div className="flex flex-col gap-3">
                {returnableItems.map((item) => (
                  <div key={item.purchaseItemId} className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-border bg-muted/20">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.medicineName}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.returnable} {t("returnable")}
                      </p>
                    </div>
                    <Input
                      type="number"
                      min="0"
                      max={item.returnable}
                      step="1"
                      inputMode="numeric"
                      className="w-24"
                      value={quantities[item.purchaseItemId] ?? ""}
                      onChange={(e) =>
                        setQuantities((prev) => ({ ...prev, [item.purchaseItemId]: e.target.value }))
                      }
                    />
                  </div>
                ))}
                <div className="flex flex-col gap-2 pt-2">
                  <Label htmlFor="returnReason">{t("returnReason")}</Label>
                  <Input id="returnReason" value={reason} onChange={(e) => setReason(e.target.value)} autoComplete="off" />
                </div>
              </div>
            )}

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
            {returnableItems.length > 0 ? (
              <Button type="submit" disabled={isPending} loading={isPending}>
                {isPending ? tCommon("loading") : t("saveReturn")}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
