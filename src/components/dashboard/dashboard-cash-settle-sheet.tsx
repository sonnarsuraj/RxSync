"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { countedTotal, DENOMINATIONS, expectedDrawerCash } from "@/lib/dashboard-counter";
import { cn, formatCurrency } from "@/lib/utils";
import { BottomSheet } from "./bottom-sheet";

export type CashTallyInputs = {
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  /** Customer payments received today. How they were paid is not recorded, so including them is the owner's call. */
  udhaarCollected: number;
};

const floatKey = (storeId: number) => `rxsync_cash_float:${storeId}`;

const num = (s: string) => {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) ? n : 0;
};

function readFloat(storeId: number): string {
  try {
    return localStorage.getItem(floatKey(storeId)) ?? "";
  } catch {
    return "";
  }
}

/** Mounted only while the sheet is open, so its fields start fresh every time. */
function TallyBody({ storeId, inputs, onClose }: { storeId: number; inputs: CashTallyInputs; onClose: () => void }) {
  const t = useTranslations("DashboardHome");
  const [float, setFloat] = useState(() => readFloat(storeId));
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [other, setOther] = useState("");
  const [includeUdhaar, setIncludeUdhaar] = useState(false);

  const expected = expectedDrawerCash({
    openingFloat: num(float),
    cashSales: inputs.cashSales,
    cashRefunds: inputs.cashRefunds,
    cashExpenses: inputs.cashExpenses,
    udhaarCollectedInCash: includeUdhaar ? inputs.udhaarCollected : 0,
  });
  const counted = countedTotal(
    Object.fromEntries(DENOMINATIONS.map((d) => [d, num(counts[d] ?? "")])) as Partial<Record<(typeof DENOMINATIONS)[number], number>>,
    num(other),
  );
  const touched = counted > 0 || Object.values(counts).some((v) => v !== "") || other !== "";
  const diff = Math.round((counted - expected) * 100) / 100;

  function changeFloat(value: string) {
    setFloat(value);
    try {
      localStorage.setItem(floatKey(storeId), value);
    } catch {
      // remembering the float is a convenience only
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">{t("tallyIntro")}</p>

      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium">{t("openingFloat")}</span>
        <Input type="number" inputMode="decimal" min={0} value={float} onChange={(e) => changeFloat(e.target.value)} placeholder="0" className="tabular-nums" />
      </label>

      <div className="flex flex-col gap-1.5 rounded-xl bg-muted/50 p-3 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">{t("cashSalesLine")}</span>
          <span className="tabular-nums">{formatCurrency(inputs.cashSales)}</span>
        </div>
        {inputs.cashRefunds > 0 ? (
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t("refundsLine")}</span>
            <span className="tabular-nums">{formatCurrency(inputs.cashRefunds)}</span>
          </div>
        ) : null}
        {inputs.cashExpenses > 0 ? (
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t("expensesLine")}</span>
            <span className="tabular-nums">{formatCurrency(inputs.cashExpenses)}</span>
          </div>
        ) : null}
        {includeUdhaar ? (
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t("udhaarLine")}</span>
            <span className="tabular-nums">{formatCurrency(inputs.udhaarCollected)}</span>
          </div>
        ) : null}
        <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-medium">
          <span>{t("expectedCash")}</span>
          <span className="tabular-nums">{formatCurrency(expected)}</span>
        </div>
      </div>

      {inputs.udhaarCollected > 0 ? (
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={includeUdhaar}
            onChange={(e) => setIncludeUdhaar(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
          />
          <span>{t("udhaarToggle", { amount: formatCurrency(inputs.udhaarCollected) })}</span>
        </label>
      ) : null}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium">{t("countNotes")}</span>
          {touched ? (
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => {
                setCounts({});
                setOther("");
              }}
            >
              {t("tallyClear")}
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {DENOMINATIONS.map((d) => (
            <label key={d} className="flex flex-col gap-1">
              <span className="text-[0.6875rem] text-muted-foreground tabular-nums">₹{d} ×</span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={counts[d] ?? ""}
                onChange={(e) => setCounts((c) => ({ ...c, [d]: e.target.value }))}
                placeholder="0"
                className="tabular-nums"
              />
            </label>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-[0.6875rem] text-muted-foreground">{t("otherCash")}</span>
          <Input type="number" inputMode="decimal" min={0} value={other} onChange={(e) => setOther(e.target.value)} placeholder="0" className="tabular-nums" />
        </label>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-border px-3 py-2.5 text-sm">
        <span className="text-muted-foreground">{t("countedTotal")}</span>
        <span className="text-base font-semibold tabular-nums">{formatCurrency(counted)}</span>
      </div>

      {touched ? (
        <p
          className={cn(
            "rounded-xl px-3 py-2 text-center text-sm font-medium",
            diff === 0 ? "bg-primary/10 text-primary" : diff < 0 ? "bg-destructive/10 text-destructive" : "bg-amber-100 dark:bg-amber-400/15 text-warning",
          )}
        >
          {diff === 0
            ? t("diffMatch")
            : diff < 0
              ? t("diffShort", { amount: formatCurrency(-diff) })
              : t("diffExcess", { amount: formatCurrency(diff) })}
        </p>
      ) : null}

      <p className="text-[0.6875rem] text-muted-foreground">{t("tallyFoot")}</p>
      <Button type="button" variant="outline" onClick={onClose}>
        {t("close")}
      </Button>
    </div>
  );
}

/** Evening cash count: expected drawer cash from today's books against the notes actually counted. A counting aid only. */
export function DashboardCashSettleSheet({
  open,
  onOpenChange,
  storeId,
  inputs,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  inputs: CashTallyInputs;
}) {
  const t = useTranslations("DashboardHome");
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={t("tallyTitle")}>
      {open ? <TallyBody storeId={storeId} inputs={inputs} onClose={() => onOpenChange(false)} /> : null}
    </BottomSheet>
  );
}
