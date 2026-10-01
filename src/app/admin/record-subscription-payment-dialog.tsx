"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recordSubscriptionPayment } from "@/lib/actions/admin-billing";

// Default monthly Pro price — matches MRR_PER_PRO used for the estimate
// fallback on the admin dashboard; editable per payment (discounts, annual).
const DEFAULT_MONTHLY_PRICE = 1999;

const METHODS = [
  { value: "upi", label: "UPI" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
  { value: "gateway", label: "Online gateway" },
  { value: "other", label: "Other" },
] as const;

function toISODate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseISODate(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Period end for N months starting at `start`: same day next month, minus one day. */
function periodEndFor(start: string, months: number) {
  const d = parseISODate(start);
  d.setMonth(d.getMonth() + months);
  d.setDate(d.getDate() - 1);
  return toISODate(d);
}

export function RecordSubscriptionPaymentDialog({
  storeId,
  storeName,
  paidUntil,
  open,
  onOpenChange,
}: {
  storeId: number;
  storeName: string;
  paidUntil: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // A renewal continues from the day after the current paid-until (so early
  // renewals don't lose days); a lapsed or first payment starts today.
  const today = toISODate(new Date());
  const defaultStart =
    paidUntil && paidUntil >= today ? toISODate(new Date(parseISODate(paidUntil).getTime() + 86_400_000)) : today;

  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(String(DEFAULT_MONTHLY_PRICE));
  const [method, setMethod] = useState<(typeof METHODS)[number]["value"]>("upi");
  const [paidOn, setPaidOn] = useState(today);
  const [periodStart, setPeriodStart] = useState(defaultStart);
  const [periodEnd, setPeriodEnd] = useState(periodEndFor(defaultStart, 1));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function choosePeriod(n: number) {
    setMonths(n);
    setPeriodEnd(periodEndFor(periodStart, n));
    setAmount(String(DEFAULT_MONTHLY_PRICE * n));
  }

  function handleSave() {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter the amount received.");
      return;
    }
    if (periodEnd < periodStart) {
      setError("Period end is before period start.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await recordSubscriptionPayment({
        storeId,
        amount: amt,
        method,
        paidOn,
        periodStart,
        periodEnd,
        reference: reference || undefined,
        note: note || undefined,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      toast.success(`Payment recorded — ${storeName} is paid until ${periodEnd}`, {
        action: res.id
          ? { label: "Receipt", onClick: () => window.open(`/subscription-receipt/${res.id}`, "_blank") }
          : undefined,
      });
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <div className="shrink-0 border-b bg-card p-5 pr-12">
          <DialogHeader>
            <DialogTitle>Record payment — {storeName}</DialogTitle>
            <DialogDescription>
              {paidUntil ? `Currently paid until ${paidUntil}.` : "No paid period yet."} Recording a payment makes the
              store Pro and active until the period end.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <div className="flex flex-wrap gap-1.5">
            {[1, 3, 6, 12].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => choosePeriod(n)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  months === n ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"
                }`}
              >
                {n === 12 ? "1 year" : `${n} month${n > 1 ? "s" : ""}`}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-amount" className="text-xs font-bold">Amount received (₹)</Label>
              <Input id="pay-amount" type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-method" className="text-xs font-bold">Method</Label>
              <select
                id="pay-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
                className="flex h-9 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {METHODS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-on" className="text-xs font-bold">Paid on</Label>
              <Input id="pay-on" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-ref" className="text-xs font-bold">Reference / UTR</Label>
              <Input id="pay-ref" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-start" className="text-xs font-bold">Period start</Label>
              <Input
                id="pay-start"
                type="date"
                value={periodStart}
                onChange={(e) => {
                  setPeriodStart(e.target.value);
                  if (e.target.value) setPeriodEnd(periodEndFor(e.target.value, months));
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-end" className="text-xs font-bold">Period end (paid until)</Label>
              <Input id="pay-end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pay-note" className="text-xs font-bold">Note</Label>
            <Input id="pay-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </div>

          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t bg-card p-4">
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={isPending} loading={isPending}>
              {isPending ? "Saving..." : "Record payment"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
