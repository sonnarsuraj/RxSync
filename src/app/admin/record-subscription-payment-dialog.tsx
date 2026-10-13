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
import { GST_PERCENT, PLAN_MONTHS, PLAN_PRICE, YEARLY_SAVING, inr, withGst, type PlanTerm } from "@/lib/plans";

// Packages are sold as 6 or 12 months at a fixed price (src/lib/plans.ts); the amount stays
// editable per payment (a founding-store discount, say) but the package decides the
// device limits and whether staff logins are allowed.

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

  const [planTerm, setPlanTerm] = useState<PlanTerm>("12m");
  const [amount, setAmount] = useState(String(withGst(PLAN_PRICE["12m"])));
  const [includesGst, setIncludesGst] = useState(true);
  const [method, setMethod] = useState<(typeof METHODS)[number]["value"]>("upi");
  const [paidOn, setPaidOn] = useState(today);
  const [periodStart, setPeriodStart] = useState(defaultStart);
  const [periodEnd, setPeriodEnd] = useState(periodEndFor(defaultStart, PLAN_MONTHS["12m"]));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function choosePackage(term: PlanTerm) {
    setPlanTerm(term);
    setPeriodEnd(periodEndFor(periodStart, PLAN_MONTHS[term]));
    setAmount(String(withGst(PLAN_PRICE[term])));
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
        planTerm,
        gstPercent: includesGst ? GST_PERCENT : 0,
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
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-2">
              {(["6m", "12m"] as const).map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => choosePackage(term)}
                  className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left ${
                    planTerm === term ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
                  }`}
                >
                  <span className="text-sm font-semibold">{term === "6m" ? "6 months" : "12 months"}</span>
                  <span className="text-xs text-muted-foreground">
                    {inr(PLAN_PRICE[term])}{GST_PERCENT > 0 ? " + GST" : ""} ·{" "}
                    {term === "6m" ? "1 computer + 1 phone, no staff logins" : "2 computers + 1 phone, staff logins"}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {GST_PERCENT > 0
                ? `Package prices are before ${GST_PERCENT}% GST, so the amount to collect is pre-filled with GST added `
                : "No GST is charged right now, so the amount to collect is the package price "}
              ({inr(withGst(PLAN_PRICE[planTerm]))} for {planTerm === "6m" ? "6" : "12"} months). 12 months saves the
              customer {inr(YEARLY_SAVING)} over two 6-month packs.
            </p>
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
                  if (e.target.value) setPeriodEnd(periodEndFor(e.target.value, PLAN_MONTHS[planTerm]));
                }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pay-end" className="text-xs font-bold">Period end (paid until)</Label>
              <Input id="pay-end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
            </div>
          </div>

          {GST_PERCENT > 0 ? (
          <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={includesGst}
              onChange={(e) => setIncludesGst(e.target.checked)}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <span className="font-semibold">Amount received includes {GST_PERCENT}% GST</span>
              <span className="block text-muted-foreground">
                The receipt then shows the taxable value and the GST separately. Untick for an amount that has no GST in it
                (a discount deal, an old payment).
              </span>
            </span>
          </label>
          ) : null}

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
