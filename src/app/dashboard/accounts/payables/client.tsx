"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setSupplierCreditDays } from "@/lib/actions/accounts";
import { PAYABLES_CSV_HEADER, PAYABLE_GROUPS, parseCreditDays, payablesCsvRows, type PayableGroup, type PayableRow } from "@/lib/payables";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { CsvButton } from "../../insights/_shared/csv-button";
import { Chip, Empty, PrintButton, PrintSheet, ReadOnlyNote, Stat, useErrorText } from "../accounts-ui";

const GROUP_TONE: Record<PayableGroup, string> = {
  overdue: "border-red-300 bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-200",
  due7: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200",
  later: "border-border bg-card",
  noTerms: "border-border bg-muted text-muted-foreground",
};

function CreditDaysEditor({ row, canWrite }: { row: PayableRow; canWrite: boolean }) {
  const t = useTranslations("Accounts");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const initial = row.creditDays === null ? "" : String(row.creditDays);
  const [value, setValue] = useState(initial);
  const parsed = parseCreditDays(value);
  const dirty = value.trim() !== initial;
  if (!canWrite) return <span className="tabular-nums">{row.creditDays ?? "-"}</span>;
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!parsed.ok || !dirty) return;
        startTransition(async () => {
          const res = await setSupplierCreditDays(row.id, parsed.value);
          if (!res.success) return void toast.error(errorText(res.error));
          toast.success(t("saved"));
          router.refresh();
        });
      }}
    >
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        max={365}
        step={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={t("creditDaysPlaceholder")}
        aria-label={t("creditDays")}
        aria-invalid={!parsed.ok}
        className="h-10 w-20 tabular-nums sm:h-8"
      />
      <Button type="submit" variant="outline" size="icon" className="size-10 sm:size-8" aria-label={t("save")} disabled={pending || !dirty || !parsed.ok}>
        <Check className="size-4" />
      </Button>
    </form>
  );
}

export function PayablesClient({
  rows,
  totals,
  canWrite,
  storeName,
}: {
  rows: PayableRow[];
  totals: { total: number; byGroup: Record<PayableGroup, { count: number; amount: number }> };
  canWrite: boolean;
  storeName: string;
}) {
  const t = useTranslations("Accounts");
  const [group, setGroup] = useState<PayableGroup | "all">("all");
  const shown = group === "all" ? rows : rows.filter((r) => r.group === group);

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label={t("totalPayable")} value={formatCurrency(totals.total)} />
        <Stat label={t("grp_overdue")} value={formatCurrency(totals.byGroup.overdue.amount)} tone={totals.byGroup.overdue.amount > 0 ? "bad" : undefined} />
        <Stat label={t("grp_due7")} value={formatCurrency(totals.byGroup.due7.amount)} tone={totals.byGroup.due7.amount > 0 ? "warn" : undefined} />
        <Stat label={t("grp_later")} value={formatCurrency(totals.byGroup.later.amount)} />
      </div>

      <div className="rx-no-print flex flex-wrap items-center gap-2 print:hidden">
        <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-1">
          <Chip active={group === "all"} onClick={() => setGroup("all")}>{t("statusAll")} ({rows.length})</Chip>
          {PAYABLE_GROUPS.map((g) => (
            <Chip key={g} active={group === g} onClick={() => setGroup(g)}>
              {t(`grp_${g}` as never)} ({totals.byGroup[g].count})
            </Chip>
          ))}
        </div>
        <CsvButton filename="supplier-payables.csv" header={PAYABLES_CSV_HEADER} rows={payablesCsvRows(shown)} label={t("exportCsv")} />
        <PrintButton />
      </div>

      <PrintSheet title={t("payables")} subtitle={t("totalPayableLine", { amount: formatCurrency(totals.total) })} storeName={storeName}>
        {shown.length === 0 ? (
          <Empty>{rows.length === 0 ? t("payablesEmpty") : t("noMatch")}</Empty>
        ) : (
          <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("supplier")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("payable")}</th>
                  <th className="px-3 py-2 font-medium">{t("lastPurchase")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("oldestAge")}</th>
                  <th className="px-3 py-2 font-medium">{t("creditDays")}</th>
                  <th className="px-3 py-2 font-medium">{t("dueDate")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t border-border align-middle">
                    <td className="px-3 py-2 font-medium">{r.name}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatCurrency(r.balance)}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.lastPurchaseDate ? formatDate(r.lastPurchaseDate) : "-"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{r.ageDays === null ? "-" : t("days", { count: r.ageDays })}</td>
                    <td className="px-3 py-2">
                      <CreditDaysEditor key={`${r.id}-${r.creditDays}`} row={r} canWrite={canWrite} />
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums", GROUP_TONE[r.group])}>
                        {r.group === "noTerms" || r.dueDate === null
                          ? t("grp_noTerms")
                          : r.group === "overdue"
                            ? t("overdueBy", { count: Math.abs(r.daysToDue ?? 0) })
                            : `${formatDate(r.dueDate)}${r.group === "due7" ? ` (${t("inDays", { count: r.daysToDue ?? 0 })})` : ""}`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">{t("payablesNote")}</p>
      </PrintSheet>
    </div>
  );
}
