"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { lockCashBookDay, saveCashBookDay, unlockCashBookDay } from "@/lib/actions/accounts";
import {
  countedFromStored,
  DENOMINATIONS,
  expectedCash,
  historyCsvRows,
  historyTotals,
  normalizeDenominations,
  shiftDay,
  varianceOf,
  varianceStatus,
  type DayFigures,
  type HistoryRow,
  type VarianceStatus,
} from "@/lib/cash-book";
import { countedTotal } from "@/lib/dashboard-counter";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { CsvButton } from "../../insights/_shared/csv-button";
import { PrintButton, PrintSheet, ReadOnlyNote, Stat, useErrorText } from "../accounts-ui";

export type SavedDayRow = {
  day: string;
  opening_float: number | string;
  expected_cash: number | string;
  counted_cash: number | string;
  variance: number | string;
  denominations: Record<string, number>;
  notes: string | null;
  locked_at: string | null;
};

const CHIP: Record<VarianceStatus, string> = {
  match: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200",
  short: "border-red-300 bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-200",
  over: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200",
};

function VarianceChip({ variance }: { variance: number }) {
  const t = useTranslations("Accounts");
  const s = varianceStatus(variance);
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums", CHIP[s])}>
      {s === "match" ? t("varMatch") : s === "short" ? t("varShort", { amount: formatCurrency(Math.abs(variance)) }) : t("varOver", { amount: formatCurrency(variance) })}
    </span>
  );
}

const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function CashBookClient({
  day,
  today,
  storeName,
  figures,
  saved,
  suggestedFloat,
  history,
  canWrite,
  isOwner,
}: {
  day: string;
  today: string;
  storeName: string;
  figures: DayFigures;
  saved: SavedDayRow | null;
  suggestedFloat: number;
  history: HistoryRow[];
  canWrite: boolean;
  isOwner: boolean;
}) {
  const t = useTranslations("Accounts");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const locked = !!saved?.locked_at;
  const readOnly = !canWrite || locked;

  const initial = useMemo(() => normalizeDenominations(saved?.denominations), [saved]);
  const [float, setFloat] = useState(String(saved ? Number(saved.opening_float) : suggestedFloat || ""));
  const [counts, setCounts] = useState<Record<number, string>>(() => Object.fromEntries(DENOMINATIONS.map((d) => [d, initial.counts[d] ? String(initial.counts[d]) : ""])));
  const [coins, setCoins] = useState(initial.coins ? String(initial.coins) : "");
  const [notes, setNotes] = useState(saved?.notes ?? "");
  // A saved day remembers only its expected figure: if it matches the "with udhaar" maths, the switch was on.
  const [includeUdhaar, setIncludeUdhaar] = useState(() => {
    if (!saved || figures.udhaarCollected <= 0) return false;
    const withU = expectedCash(figures, Number(saved.opening_float), true);
    return Math.abs(withU - Number(saved.expected_cash)) < 0.01;
  });

  const countsNum = Object.fromEntries(DENOMINATIONS.map((d) => [d, Math.floor(num(counts[d] ?? ""))])) as Partial<Record<(typeof DENOMINATIONS)[number], number>>;
  const counted = countedTotal(countsNum, num(coins));
  const expected = locked && saved ? Number(saved.expected_cash) : expectedCash(figures, num(float), includeUdhaar);
  const variance = locked && saved ? Number(saved.variance) : varianceOf(counted, expected);
  const shownCounted = locked && saved ? countedFromStored(saved.denominations) : counted;

  const go = (d: string) => router.push(`/dashboard/accounts/cash-book?day=${d}`);

  const payload = () => ({
    day,
    openingFloat: num(float),
    includeUdhaar,
    denominations: { ...Object.fromEntries(DENOMINATIONS.map((d) => [String(d), countsNum[d] ?? 0])), coins: num(coins) },
    notes: notes.trim() || undefined,
  });

  const save = (thenLock: boolean) =>
    startTransition(async () => {
      const res = await saveCashBookDay(payload());
      if (!res.success) return void toast.error(errorText(res.error));
      if (thenLock) {
        const l = await lockCashBookDay(day);
        if (!l.success) return void toast.error(errorText(l.error));
        toast.success(t("dayLocked"));
      } else toast.success(t("saved"));
      router.refresh();
    });

  const unlock = () => {
    if (!window.confirm(t("confirmUnlock"))) return;
    startTransition(async () => {
      const res = await unlockCashBookDay(day);
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("dayUnlocked"));
      router.refresh();
    });
  };

  const totals = historyTotals(history);

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}

      <div className="rx-no-print flex flex-wrap items-end gap-2 print:hidden">
        <Button type="button" variant="outline" size="icon" className="size-10" aria-label={t("prevDay")} onClick={() => go(shiftDay(day, -1))}>
          <ChevronLeft className="size-4" />
        </Button>
        <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
          {t("day")}
          <Input type="date" value={day} max={today} onChange={(e) => e.target.value && go(e.target.value)} className="h-10 w-[10rem]" />
        </label>
        <Button type="button" variant="outline" size="icon" className="size-10" aria-label={t("nextDay")} disabled={day >= today} onClick={() => go(shiftDay(day, 1))}>
          <ChevronRight className="size-4" />
        </Button>
        {day !== today ? (
          <Button type="button" variant="outline" className="h-10 whitespace-nowrap" onClick={() => go(today)}>
            {t("goToday")}
          </Button>
        ) : null}
        {locked ? (
          <span className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-medium">
            <Lock className="size-3.5" /> {t("lockedBadge")}
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <PrintButton />
        </div>
      </div>

      <PrintSheet title={t("cashBook")} subtitle={formatDate(day)} storeName={storeName}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label={t("cashSales")} value={formatCurrency(figures.cashSales)} />
          <Stat label={t("cashRefunds")} value={formatCurrency(figures.cashRefunds)} />
          <Stat label={t("cashExpenses")} value={formatCurrency(figures.cashExpenses)} />
          <Stat label={t("udhaarCollected")} value={formatCurrency(figures.udhaarCollected)} />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cb-float" className="text-xs">{t("openingFloat")}</Label>
              <Input id="cb-float" type="number" inputMode="decimal" min={0} step="0.01" value={float} onChange={(e) => setFloat(e.target.value)} disabled={readOnly} className="h-10 tabular-nums" />
              {!saved && suggestedFloat > 0 ? <p className="text-xs text-muted-foreground">{t("floatHint", { amount: formatCurrency(suggestedFloat) })}</p> : null}
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{t("includeUdhaar")}</span>
              <Switch checked={includeUdhaar} onCheckedChange={setIncludeUdhaar} disabled={readOnly} aria-label={t("includeUdhaar")} />
            </label>
            <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm max-sm:sticky max-sm:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-sm:z-10 max-sm:bg-card max-sm:pb-2 max-sm:shadow-[0_-6px_10px_-6px_rgba(15,23,42,0.12)]">
              <p className="text-xs text-muted-foreground print:hidden">{t("olderCashNote")}</p>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t("expectedCash")}</dt>
                <dd className="font-semibold tabular-nums">{formatCurrency(expected)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t("countedCash")}</dt>
                <dd className="font-semibold tabular-nums">{formatCurrency(shownCounted)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{t("variance")}</dt>
                <dd>
                  <VarianceChip variance={variance} />
                </dd>
              </div>
            </dl>
          </section>

          <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <h2 className="text-sm font-medium">{t("denominations")}</h2>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
              {DENOMINATIONS.map((d) => (
                <label key={d} className="flex flex-col gap-1 text-xs text-muted-foreground">
                  <span className="tabular-nums">₹{d}</span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={counts[d] ?? ""}
                    onChange={(e) => setCounts({ ...counts, [d]: e.target.value })}
                    disabled={readOnly}
                    placeholder="0"
                    className="h-10 tabular-nums"
                  />
                </label>
              ))}
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                <span>{t("coins")}</span>
                <Input type="number" inputMode="decimal" min={0} step="0.01" value={coins} onChange={(e) => setCoins(e.target.value)} disabled={readOnly} placeholder="0" className="h-10 tabular-nums" />
              </label>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cb-notes" className="text-xs">{t("notes")}</Label>
              <Input id="cb-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} disabled={readOnly} className="h-10" />
            </div>
          </section>
        </div>

        {canWrite ? (
          <div className="rx-no-print mt-4 flex flex-wrap gap-2 print:hidden">
            {!locked ? (
              <>
                <Button type="button" className="h-10 whitespace-nowrap" disabled={pending} loading={pending} onClick={() => save(false)}>
                  {t("saveDay")}
                </Button>
                <Button type="button" variant="outline" className="h-10 gap-1.5 whitespace-nowrap" disabled={pending} onClick={() => save(true)}>
                  <Lock className="size-4" /> {t("lockDay")}
                </Button>
              </>
            ) : isOwner ? (
              <Button type="button" variant="outline" className="h-10 gap-1.5 whitespace-nowrap" disabled={pending} onClick={unlock}>
                <LockOpen className="size-4" /> {t("unlockDay")}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">{t("lockedOwnerOnly")}</p>
            )}
          </div>
        ) : null}

        <section className="mt-6 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">{t("history30")}</h2>
            <div className="rx-no-print print:hidden">
              <CsvButton
                filename={`cash-book-${day}.csv`}
                header={[t("csvDay"), t("openingFloat"), t("expectedCash"), t("countedCash"), t("variance"), t("csvState")]}
                rows={historyCsvRows(history)}
                label={t("exportCsv")}
              />
            </div>
          </div>
          {history.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{t("historyEmpty")}</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground tabular-nums">{t("historySummary", { days: totals.days, short: totals.short, over: totals.over, net: formatCurrency(totals.netVariance) })}</p>
              <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card">
                <table className="w-full min-w-[34rem] text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("day")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("openingFloat")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("expectedCash")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("countedCash")}</th>
                      <th className="px-3 py-2 font-medium">{t("variance")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.day} className="border-t border-border">
                        <td className="whitespace-nowrap px-3 py-2">
                          <button type="button" className="rx-no-print font-medium text-primary underline-offset-2 hover:underline print:hidden" onClick={() => go(h.day)}>
                            {formatDate(h.day)}
                          </button>
                          <span className="hidden print:inline">{formatDate(h.day)}</span>
                          {h.locked_at ? <Lock className="ml-1.5 inline size-3 text-muted-foreground" aria-label={t("lockedBadge")} /> : null}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(Number(h.opening_float))}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(Number(h.expected_cash))}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(Number(h.counted_cash))}</td>
                        <td className="px-3 py-2">
                          <VarianceChip variance={Number(h.variance)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </PrintSheet>
    </div>
  );
}
