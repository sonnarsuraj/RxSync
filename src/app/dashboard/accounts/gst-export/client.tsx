"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FileSpreadsheet, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import { monthLabel } from "@/lib/month-utils";
import { PURCHASE_CSV_HEADER, RATE_CSV_HEADER, SALES_CSV_HEADER, UNALLOCATED, rateCsvRows, type GstSummary, type RegisterTotals } from "@/lib/gst-summary";
import { CsvButton } from "../../insights/_shared/csv-button";
import { PrintButton, PrintSheet, Stat } from "../accounts-ui";

export function GstExportClient({
  month,
  maxMonth,
  storeName,
  salesRows,
  purchaseRows,
  salesTotals,
  purchaseTotals,
  summary,
}: {
  month: string;
  maxMonth: string;
  storeName: string;
  salesRows: (string | number)[][];
  purchaseRows: (string | number)[][];
  salesTotals: RegisterTotals;
  purchaseTotals: RegisterTotals;
  summary: GstSummary;
}) {
  const t = useTranslations("Accounts");
  const router = useRouter();
  const label = monthLabel(month);
  const money = (v: number) => formatCurrency(v);
  const th = "px-3 py-2 text-right font-medium";
  const td = "px-3 py-2 text-right tabular-nums";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>{t("gstDisclaimer")}</p>
      </div>

      <div className="rx-no-print flex flex-wrap items-end gap-2 print:hidden">
        <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
          {t("month")}
          <Input type="month" value={month} max={maxMonth} onChange={(e) => e.target.value && router.push(`/dashboard/accounts/gst-export?month=${e.target.value}`)} className="h-10 w-[10rem]" />
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <CsvButton filename={`sales-register-${month}.csv`} header={SALES_CSV_HEADER} rows={salesRows} label={t("salesRegisterCsv")} />
          <CsvButton filename={`purchase-register-${month}.csv`} header={PURCHASE_CSV_HEADER} rows={purchaseRows} label={t("purchaseRegisterCsv")} />
          <CsvButton filename={`gst-rate-summary-${month}.csv`} header={RATE_CSV_HEADER} rows={rateCsvRows(summary)} label={t("rateSummaryCsv")} />
          {/* Same tables as Reports > GST: lib/gstr1.ts, served by app/dashboard/reports/gstr1/route.ts. */}
          <Button variant="outline" className="h-10 gap-1.5 whitespace-nowrap" nativeButton={false} render={<a href={`/dashboard/reports/gstr1?period=${month}`} download />}>
            <FileSpreadsheet className="size-4" />
            {t("gstr1Workbook")}
          </Button>
          <PrintButton />
        </div>
      </div>

      <PrintSheet title={t("gstExport")} subtitle={`${label} - ${t("gstDisclaimerShort")}`} storeName={storeName}>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label={t("outputTax")} value={money(summary.outputTax)} />
          <Stat label={t("inputTax")} value={money(summary.inputTax)} />
          <Stat label={summary.netPayable >= 0 ? t("netPayable") : t("netCredit")} value={money(Math.abs(summary.netPayable))} tone={summary.netPayable > 0 ? "warn" : "good"} />
          <Stat label={t("billsCount")} value={`${salesTotals.count} / ${purchaseTotals.count}`} />
        </div>

        <h2 className="mt-5 mb-2 text-sm font-medium">{t("rateWise", { month: label })}</h2>
        {summary.rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">{t("gstEmpty")}</p>
        ) : (
          <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">{t("rate")}</th>
                  <th className={th}>{t("salesTaxable")}</th>
                  <th className={th}>CGST</th>
                  <th className={th}>SGST</th>
                  <th className={th}>IGST</th>
                  <th className={th}>{t("purchaseTaxable")}</th>
                  <th className={th}>CGST</th>
                  <th className={th}>SGST</th>
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r) => (
                  <tr key={r.rate} className="border-t border-border">
                    <td className="px-3 py-2 font-medium tabular-nums">{r.rate === UNALLOCATED ? t("unallocated") : `${r.rate}%`}</td>
                    <td className={td}>{money(r.salesTaxable)}</td>
                    <td className={td}>{money(r.salesCgst)}</td>
                    <td className={td}>{money(r.salesSgst)}</td>
                    <td className={td}>{money(r.salesIgst)}</td>
                    <td className={td}>{money(r.purchaseTaxable)}</td>
                    <td className={td}>{money(r.purchaseCgst)}</td>
                    <td className={td}>{money(r.purchaseSgst)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                  <td className="px-3 py-2">{t("total")}</td>
                  <td className={td}>{money(summary.totals.salesTaxable)}</td>
                  <td className={td}>{money(summary.totals.salesCgst)}</td>
                  <td className={td}>{money(summary.totals.salesSgst)}</td>
                  <td className={td}>{money(summary.totals.salesIgst)}</td>
                  <td className={td}>{money(summary.totals.purchaseTaxable)}</td>
                  <td className={td}>{money(summary.totals.purchaseCgst)}</td>
                  <td className={td}>{money(summary.totals.purchaseSgst)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">{t("gstNotes")}</p>
      </PrintSheet>
    </div>
  );
}
