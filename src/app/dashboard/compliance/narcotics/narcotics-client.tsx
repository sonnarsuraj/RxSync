"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { registerFlags } from "@/lib/compliance";
import { formatDate } from "@/lib/utils";
import { CsvButton, EmptyState, PrintButton, PrintSheet } from "../compliance-ui";

export type NarcoticMedicine = {
  id: number;
  name: string;
  schedule: string;
  unit: string;
  currentStock: number;
  opening: number;
  received: number;
  sold: number;
  closing: number;
  saleLines: { id: number; saleId: number; saleNumber: string; date: string; customer: string | null; phone: string | null; batchNo: string | null; qty: number; doctor: string | null; doctorReg: string | null }[];
  buyLines: { id: number; date: string; invoice: string | null; supplier: string | null; batchNo: string | null; qty: number }[];
};

export function NarcoticsClient({ rows, storeName, fromKey, toKey }: { rows: NarcoticMedicine[]; storeName: string; fromKey: string; toKey: string }) {
  const t = useTranslations("Compliance");
  if (rows.length === 0) return <EmptyState>{t("narcoticsEmpty")}</EmptyState>;

  const csvRows: unknown[][] = [];
  for (const r of rows) {
    csvRows.push([r.name, r.schedule, "SUMMARY", "", "", "", "", r.opening, r.received, r.sold, r.closing]);
    for (const b of r.buyLines) csvRows.push([r.name, r.schedule, "RECEIVED", formatDate(b.date), b.invoice ?? "", b.supplier ?? "", b.batchNo ?? "", "", b.qty, "", ""]);
    for (const s of r.saleLines) csvRows.push([r.name, r.schedule, "SOLD", formatDate(s.date), s.saleNumber, [s.customer, s.phone].filter(Boolean).join(" "), s.batchNo ?? "", "", "", s.qty, ""]);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rx-no-print flex flex-wrap justify-end gap-2 print:hidden">
        <CsvButton
          filename={`narcotics-register_${fromKey}_${toKey}.csv`}
          headers={[t("colMedicine"), t("colSchedule"), "Type", t("colDate"), t("colBillNo"), t("colPatient"), t("colBatch"), t("colOpening"), t("colReceived"), t("colSold"), t("colClosing")]}
          rows={csvRows}
        />
        <PrintButton />
      </div>

      <PrintSheet title={t("narcotics")} subtitle={`${fromKey} to ${toKey}`} storeName={storeName}>
        <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card print:rounded-none print:border-0">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{t("colMedicine")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("colOpening")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("colReceived")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("colSold")}</th>
                <th className="px-3 py-2 text-right font-medium">{t("colClosing")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium">
                    {r.name} <Badge variant="warning" className="ml-1 align-middle print:border print:border-black print:bg-white print:text-black">{r.schedule === "NDPS" ? "NDPS" : `${t("scheduleWord")} ${r.schedule}`}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.opening}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.received}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.sold}</td>
                  <td className={"px-3 py-2 text-right font-semibold tabular-nums " + (r.closing < 0 ? "text-destructive" : "")}>{r.closing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{t("narcoticsFootnote")}</p>

        {rows.map((r) => (
          <section key={r.id} className="mt-5 break-inside-avoid">
            <h2 className="mb-1.5 text-sm font-semibold">
              {r.name} <span className="font-normal text-muted-foreground">({r.unit}) - {t("stockNow")}: {r.currentStock}</span>
            </h2>
            {r.saleLines.length === 0 && r.buyLines.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("noMovements")}</p>
            ) : (
              <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card print:rounded-none print:border-0">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("colDate")}</th>
                      <th className="px-3 py-2 font-medium">{t("colMovement")}</th>
                      <th className="px-3 py-2 font-medium">{t("colRef")}</th>
                      <th className="px-3 py-2 font-medium">{t("colPatientOrSupplier")}</th>
                      <th className="px-3 py-2 font-medium">{t("colBatch")}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("colQty")}</th>
                      <th className="px-3 py-2 font-medium">{t("colDoctor")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {r.buyLines.map((b) => (
                      <tr key={`b${b.id}`}>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDate(b.date)}</td>
                        <td className="px-3 py-2">{t("received")}</td>
                        <td className="px-3 py-2">{b.invoice ?? "-"}</td>
                        <td className="px-3 py-2">{b.supplier ?? "-"}</td>
                        <td className="px-3 py-2">{b.batchNo ?? "-"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">+{b.qty}</td>
                        <td className="px-3 py-2">-</td>
                      </tr>
                    ))}
                    {r.saleLines.map((s) => {
                      const f = registerFlags(s.doctor, s.doctorReg);
                      return (
                        <tr key={`s${s.id}`} className={f.complete ? "" : "bg-amber-50/70 dark:bg-amber-400/5"}>
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDate(s.date)}</td>
                          <td className="px-3 py-2">{t("sold")}</td>
                          <td className="px-3 py-2">{s.saleNumber}</td>
                          <td className="px-3 py-2">{s.customer ?? t("walkIn")}{s.phone ? ` · ${s.phone}` : ""}</td>
                          <td className="px-3 py-2">{s.batchNo ?? "-"}</td>
                          <td className="px-3 py-2 text-right tabular-nums">-{s.qty}</td>
                          <td className={"px-3 py-2 " + (f.complete ? "" : "rx-flag text-amber-700 dark:text-amber-300")}>
                            {f.missingDoctor ? t("missing") : s.doctor}
                            {" / "}
                            {f.missingRegNo ? t("missing") : s.doctorReg}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}
      </PrintSheet>
    </div>
  );
}
