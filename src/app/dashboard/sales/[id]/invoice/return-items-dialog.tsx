"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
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
import { createSaleReturn } from "@/lib/actions/sale-returns";

type ReturnableItem = {
  saleItemId: number;
  medicineName: string;
  returnable: number;
};

export function ReturnItemsDialog({
  saleId,
  items,
}: {
  saleId: number;
  items: ReturnableItem[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const returnableItems = items.filter((item) => item.returnable > 0);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const toReturn = returnableItems
      .map((item) => ({ saleItemId: item.saleItemId, quantity: Number(quantities[item.saleItemId]) || 0 }))
      .filter((item) => item.quantity > 0);

    if (toReturn.length === 0) {
      setError("Enter a quantity to return for at least one item.");
      return;
    }

    startTransition(async () => {
      const result = await createSaleReturn({ saleId, items: toReturn, reason: reason.trim() || undefined });
      if (result.error) {
        toast.error(
          result.error === "exceedsReturnable"
            ? "That quantity exceeds what's still returnable for this item."
            : "Could not save the return. Please try again.",
        );
        return;
      }
      toast.success("Return recorded and stock updated.");
      setOpen(false);
      setQuantities({});
      setReason("");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 shadow transition-colors hover:bg-neutral-50"
          >
            <RotateCcw className="h-4 w-4" /> Return Items
          </button>
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Return items</DialogTitle>
            <DialogDescription>This adds returned stock back to inventory and credits the customer.</DialogDescription>
          </DialogHeader>

          {returnableItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">Everything on this sale has already been returned.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {returnableItems.map((item) => (
                <div key={item.saleItemId} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.medicineName}</p>
                    <p className="text-xs text-muted-foreground">{item.returnable} returnable</p>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    max={item.returnable}
                    step="1"
                    inputMode="numeric"
                    className="w-24"
                    value={quantities[item.saleItemId] ?? ""}
                    onChange={(e) =>
                      setQuantities((prev) => ({ ...prev, [item.saleItemId]: e.target.value }))
                    }
                  />
                </div>
              ))}
              <div className="flex flex-col gap-2">
                <Label htmlFor="reason">Reason (optional)</Label>
                <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} autoComplete="off" />
              </div>
            </div>
          )}

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            {returnableItems.length > 0 ? (
              <Button type="submit" disabled={isPending}>
                {isPending ? "Saving..." : "Save return"}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
