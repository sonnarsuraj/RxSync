"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { setCustomerOpeningBalance } from "@/lib/actions/customers";
import { setSupplierOpeningBalance } from "@/lib/actions/suppliers";
import { formatCurrency } from "@/lib/utils";

const errorKeys: Record<string, string> = {
  invalidOpeningBalance: "errorInvalidOpeningBalance",
  balanceNotAllowed: "errorBalanceNotAllowed",
  balanceSaveFailed: "errorBalanceSaveFailed",
};

/**
 * Sets or corrects the udhaar a customer already had when they joined RxSync. `currentOpening` is the opening balance
 * already on record (signed: positive = customer owes). The amount entered here is the WHOLE opening balance, not an
 * addition; the ledger gets one new row for the difference, so nothing is ever overwritten and a repeat is harmless.
 */
export function OpeningBalanceDialog({
  party = "customer",
  customerId,
  customerName,
  currentOpening,
  trigger,
}: {
  /** Whose ledger: a customer's udhaar or a supplier's payable. The strings come from the matching namespace. */
  party?: "customer" | "supplier";
  /** The customer's / supplier's id (kept as customerId for the existing customer call sites). */
  customerId: number;
  customerName: string;
  currentOpening: number;
  trigger: React.ReactElement;
}) {
  const t = useTranslations(party === "customer" ? "Customers" : "Suppliers");
  const tCommon = useTranslations("Common");
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"owes" | "advance">(currentOpening < 0 ? "advance" : "owes");
  const [amount, setAmount] = useState(currentOpening === 0 ? "" : String(Math.abs(currentOpening)));
  const [asOf, setAsOf] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const today = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setType(currentOpening < 0 ? "advance" : "owes");
      setAmount(currentOpening === 0 ? "" : String(Math.abs(currentOpening)));
      setAsOf("");
      setNote("");
      setError(null);
    }
  }

  function handleSave() {
    setError(null);
    const value = amount.trim() === "" ? 0 : Number(amount);
    if (!Number.isFinite(value) || value < 0) {
      setError("invalidOpeningBalance");
      return;
    }
    startTransition(async () => {
      const save = party === "customer" ? setCustomerOpeningBalance : setSupplierOpeningBalance;
      const res = await save(customerId, {
        amount: value,
        type,
        asOf: asOf || null,
        note: note.trim() || null,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      toast.success(res.unchanged ? t("openingUnchanged") : t("openingSaved"));
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("openingDialogTitle")}</DialogTitle>
          <DialogDescription>{t("openingDialogDescription", { name: customerName })}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {currentOpening !== 0 ? (
            <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              {t("openingCurrent", {
                amount: formatCurrency(Math.abs(currentOpening)),
                kind: currentOpening > 0 ? t("openingKindOwes") : t("openingKindAdvance"),
              })}
            </p>
          ) : null}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t("openingTypeLabel")}</legend>
            {(["owes", "advance"] as const).map((value) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
              >
                <input
                  type="radio"
                  name="opening-type"
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                  className="accent-[var(--primary)]"
                />
                {value === "owes" ? t("openingOwes") : t("openingAdvance")}
              </label>
            ))}
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="ob-amount">{t("openingAmount")}</Label>
              <Input
                id="ob-amount"
                type="number"
                min="0"
                max="99999999.99"
                step="0.01"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ob-asof">{t("openingAsOf")}</Label>
              <Input id="ob-asof" type="date" max={today} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="ob-note">{t("openingNote")}</Label>
            <Input
              id="ob-note"
              maxLength={200}
              placeholder={t("openingNotePlaceholder")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("openingReplaceHint")}</p>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {t(errorKeys[error] ?? "errorBalanceSaveFailed")}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            {tCommon("cancel")}
          </Button>
          <Button type="button" onClick={handleSave} disabled={pending} loading={pending}>
            {pending ? tCommon("loading") : tCommon("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
