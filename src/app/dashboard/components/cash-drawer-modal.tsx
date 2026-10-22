"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { countedTotal, DENOMINATIONS, expectedDrawerCash } from "@/lib/dashboard-counter";
import { cn, formatCurrency } from "@/lib/utils";

export type CashTally = {
  cashSales: number;
  cashRefunds: number;
  cashExpenses: number;
  /** Customer payments received today. How they were paid is not recorded, so including them is the owner's call. */
  udhaarCollected: number;
};

// Same key as the phone/tablet tally sheet, so the float typed on one is already there on the other.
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

/** Mounted only while the dialog is open, so the counts start fresh every time. */
function DrawerBody({ storeId, storeName, tally }: { storeId: number; storeName: string; tally: CashTally }) {
  const t = useTranslations("DashboardDesktop");
  const th = useTranslations("DashboardHome");
  const [float, setFloat] = useState(() => readFloat(storeId));
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [other, setOther] = useState("");
  const [includeUdhaar, setIncludeUdhaar] = useState(false);

  const expected = expectedDrawerCash({
    openingFloat: num(float),
    cashSales: tally.cashSales,
    cashRefunds: tally.cashRefunds,
    cashExpenses: tally.cashExpenses,
    udhaarCollectedInCash: includeUdhaar ? tally.udhaarCollected : 0,
  });
  const counted = countedTotal(
    Object.fromEntries(DENOMINATIONS.map((d) => [d, num(counts[d] ?? "")])) as Partial<Record<(typeof DENOMINATIONS)[number], number>>,
    num(other),
  );
  const touched = counted > 0 || other !== "" || Object.values(counts).some((v) => v !== "");
  const diff = Math.round((counted - expected) * 100) / 100;
  const status = !touched ? "idle" : diff === 0 ? "match" : diff < 0 ? "short" : "over";

  function changeFloat(value: string) {
    setFloat(value);
    try {
      localStorage.setItem(floatKey(storeId), value);
    } catch {
      // remembering the float is a convenience only
    }
  }

  const summary = t("drawerShareMsg", {
    store: storeName,
    expected: formatCurrency(expected),
    counted: formatCurrency(counted),
    result: status === "match" ? t("drawerMatch") : status === "short" ? t("drawerShort", { amount: formatCurrency(-diff) }) : t("drawerOver", { amount: formatCurrency(diff) }),
  });

  const lines: { label: string; value: number; sign: "+" | "-" }[] = [
    { label: t("drawerFloat"), value: num(float), sign: "+" },
    { label: t("drawerCashSales"), value: tally.cashSales, sign: "+" },
    { label: t("drawerRefunds"), value: tally.cashRefunds, sign: "-" },
    { label: t("drawerExpenses"), value: tally.cashExpenses, sign: "-" },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">{t("drawerFloatLabel")}</span>
          <Input type="number" inputMode="decimal" min={0} value={float} onChange={(e) => changeFloat(e.target.value)} placeholder="0" className="tabular-nums" />
        </label>

        <div className="flex flex-col gap-1.5 rounded-xl bg-muted p-3 text-sm">
          {lines.map((l) =>
            l.value > 0 || l.label === t("drawerCashSales") ? (
              <div key={l.label} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{l.label}</span>
                <span className="tabular-nums">
                  {l.sign === "-" ? "− " : ""}
                  {formatCurrency(l.value)}
                </span>
              </div>
            ) : null,
          )}
          {tally.udhaarCollected > 0 ? (
            <label className="flex cursor-pointer items-start gap-2 pt-1 text-xs text-muted-foreground">
              <input type="checkbox" className="mt-0.5 size-3.5 accent-primary" checked={includeUdhaar} onChange={(e) => setIncludeUdhaar(e.target.checked)} />
              <span>{t("drawerInclUdhaar", { amount: formatCurrency(tally.udhaarCollected) })}</span>
            </label>
          ) : null}
          <div className="mt-1 flex justify-between gap-3 border-t border-border pt-2 font-semibold">
            <span>{t("drawerExpected")}</span>
            <span className="tabular-nums">{formatCurrency(expected)}</span>
          </div>
        </div>

        <div
          className={cn(
            "rounded-xl border px-3 py-2.5 text-sm font-semibold",
            status === "idle" && "border-border bg-card text-muted-foreground",
            status === "match" && "border-primary/30 bg-primary/10 text-primary",
            status === "short" && "border-destructive/30 bg-destructive/10 text-destructive",
            status === "over" && "border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300",
          )}
          aria-live="polite"
        >
          {status === "idle"
            ? t("drawerIdle")
            : status === "match"
              ? `✓ ${t("drawerMatch")}`
              : status === "short"
                ? t("drawerShort", { amount: formatCurrency(-diff) })
                : t("drawerOver", { amount: formatCurrency(diff) })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">{t("drawerCount")}</span>
          {touched ? (
            <button
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => {
                setCounts({});
                setOther("");
              }}
            >
              {th("tallyClear")}
            </button>
          ) : null}
        </div>
        {DENOMINATIONS.map((d) => (
          <div key={d} className="flex items-center gap-2">
            <span className="w-14 shrink-0 text-sm font-semibold tabular-nums">₹{d}</span>
            <span className="text-muted-foreground">×</span>
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              value={counts[d] ?? ""}
              onChange={(e) => setCounts((c) => ({ ...c, [d]: e.target.value }))}
              placeholder="0"
              className="h-8 w-20 tabular-nums"
              aria-label={`₹${d}`}
            />
            <span className="ml-auto text-sm tabular-nums text-muted-foreground">{formatCurrency(d * Math.max(0, Math.floor(num(counts[d] ?? ""))))}</span>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-sm font-semibold">{t("drawerCoins")}</span>
          <span className="text-muted-foreground">₹</span>
          <Input type="number" inputMode="decimal" min={0} value={other} onChange={(e) => setOther(e.target.value)} placeholder="0" className="h-8 w-20 tabular-nums" aria-label={t("drawerCoins")} />
        </div>
        <div className="mt-1 flex justify-between border-t border-border pt-2 text-sm font-semibold">
          <span>{t("drawerCounted")}</span>
          <span className="tabular-nums">{formatCurrency(counted)}</span>
        </div>
        {touched ? (
          <Button
            variant="outline"
            className="mt-2"
            render={<a href={`https://wa.me/?text=${encodeURIComponent(summary)}`} target="_blank" rel="noopener noreferrer" />}
            nativeButton={false}
          >
            <MessageCircle className="text-[#25D366]" /> {t("drawerShare")}
          </Button>
        ) : (
          <Button variant="outline" className="mt-2" disabled>
            <MessageCircle /> {t("drawerShare")}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Evening cash count on the desktop: tick off the notes in the drawer against what today's bills say should be there. */
export function CashDrawerModal({
  open,
  onOpenChange,
  storeId,
  storeName,
  tally,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  storeName: string;
  tally: CashTally;
}) {
  const t = useTranslations("DashboardDesktop");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("drawerTitle")}</DialogTitle>
          <DialogDescription>{t("drawerIntro")}</DialogDescription>
        </DialogHeader>
        <DrawerBody storeId={storeId} storeName={storeName} tally={tally} />
      </DialogContent>
    </Dialog>
  );
}
