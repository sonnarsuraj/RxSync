"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { registerFlags, type RegisterSchedule } from "@/lib/compliance";
import { formatDate } from "@/lib/utils";
import { CsvButton, EmptyState, FilterChip, PrintButton, PrintSheet } from "../compliance-ui";

export type RegisterRow = {
  id: number;
  saleId: number;
  saleNumber: string;
  date: string;
  customerName: string | null;
  phone: string | null;
  medicine: string;
  schedule: RegisterSchedule;
  batchNo: string | null;
  qty: number;
  doctorName: string | null;
  doctorRegNo: string | null;
};

const FILTERS: Array<RegisterSchedule | "all"> = ["all", "H", "H1", "X", "NDPS", "RX"];

export function ScheduleRegisterClient({ rows, storeName, fromKey, toKey }: { rows: RegisterRow[]; storeName: string; fromKey: string; toKey: string }) {
  const t = useTranslations("Compliance");
  const [filter, setFilter] = useState<RegisterSchedule | "all">("all");
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const label = (s: RegisterSchedule) => (s === "RX" ? t("scheduleRx") : s === "NDPS" ? "NDPS" : `${t("scheduleWord")} ${s}`);

  const shown = useMemo(
    () =>
      rows.filter((r) => {
        if (filter !== "all" && r.schedule !== filter) return false;
        if (onlyIncomplete && registerFlags(r.doctorName, r.doctorRegNo).complete) return false;
        return true;
      }),
    [rows, filter, onlyIncomplete],
  );
  const incompleteCount = useMemo(() => rows.filter((r) => !registerFlags(r.doctorName, r.doctorRegNo).complete).length, [rows]);

  const csvRows = shown.map((r) => [
    formatDate(r.date),
    r.saleNumber,
    r.customerName ?? "",
    r.phone ?? "",
    r.medicine,
    r.schedule === "RX" ? "Rx" : r.schedule,
    r.batchNo ?? "",
    r.qty,
    r.doctorName ?? "",
    r.doctorRegNo ?? "",
  ]);

  const subtitle = `${fromKey} to ${toKey}${filter !== "all" ? ` · ${label(filter)}` : ""}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="rx-no-print flex flex-col gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => (
            <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {f === "all" ? t("filterAll") : label(f)}
              {f !== "all" ? ` (${rows.filter((r) => r.schedule === f).length})` : ` (${rows.length})`}
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOnlyIncomplete((v) => !v)}
            aria-pressed={onlyIncomplete}
            className={
              "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium sm:h-8 sm:text-xs " +
              (onlyIncomplete ? "border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200" : "border-border bg-card hover:bg-muted")
            }
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {t("onlyIncomplete", { count: incompleteCount })}
          </button>
          <div className="flex flex-wrap gap-2">
            <CsvButton
              filename={`schedule-register_${fromKey}_${toKey}.csv`}
              headers={[t("colDate"), t("colBillNo"), t("colPatient"), t("colPhone"), t("colMedicine"), t("colSchedule"), t("colBatch"), t("colQty"), t("colDoctor"), t("colDoctorReg")]}
              rows={csvRows}
              disabled={shown.length === 0}
            />
            <PrintButton />
          </div>
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState>{rows.length === 0 ? t("registerEmpty") : t("noMatches")}</EmptyState>
      ) : (
        <PrintSheet title={t("scheduleRegister")} subtitle={subtitle} storeName={storeName} landscape>
          {/* Phones: one card per line */}
          <ul className="flex flex-col gap-2 md:hidden print:hidden">
            {shown.map((r) => {
              const f = registerFlags(r.doctorName, r.doctorRegNo);
              return (
                <li key={r.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{r.medicine}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(r.date)} ·{" "}
                        <Link href={`/dashboard/sales/${r.saleId}/invoice`} className="text-primary underline-offset-2 hover:underline">
                          {r.saleNumber}
                        </Link>
                      </p>
                    </div>
                    <Badge variant={r.schedule === "RX" ? "secondary" : "warning"}>{label(r.schedule)}</Badge>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">{t("colPatient")}</dt>
                    <dd className="truncate text-right">{r.customerName ?? t("walkIn")}{r.phone ? ` · ${r.phone}` : ""}</dd>
                    <dt className="text-muted-foreground">{t("colBatch")} / {t("colQty")}</dt>
                    <dd className="text-right tabular-nums">{r.batchNo ?? "-"} / {r.qty}</dd>
                    <dt className="text-muted-foreground">{t("colDoctor")}</dt>
                    <dd className={"truncate text-right " + (f.missingDoctor ? "font-medium text-amber-700 dark:text-amber-300" : "")}>{f.missingDoctor ? t("missing") : r.doctorName}</dd>
                    <dt className="text-muted-foreground">{t("colDoctorReg")}</dt>
                    <dd className={"truncate text-right " + (f.missingRegNo ? "font-medium text-amber-700 dark:text-amber-300" : "")}>{f.missingRegNo ? t("missing") : r.doctorRegNo}</dd>
                  </dl>
                </li>
              );
            })}
          </ul>

          <div className="rx-scroll hidden overflow-x-auto rounded-lg border border-border bg-card md:block print:block print:rounded-none print:border-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("colDate")}</th>
                  <th className="px-3 py-2 font-medium">{t("colBillNo")}</th>
                  <th className="px-3 py-2 font-medium">{t("colPatient")}</th>
                  <th className="px-3 py-2 font-medium">{t("colMedicine")}</th>
                  <th className="px-3 py-2 font-medium">{t("colSchedule")}</th>
                  <th className="px-3 py-2 font-medium">{t("colBatch")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("colQty")}</th>
                  <th className="px-3 py-2 font-medium">{t("colDoctor")}</th>
                  <th className="px-3 py-2 font-medium">{t("colDoctorReg")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => {
                  const f = registerFlags(r.doctorName, r.doctorRegNo);
                  return (
                    <tr key={r.id} className={f.complete ? "" : "bg-amber-50/70 dark:bg-amber-400/5"}>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatDate(r.date)}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <Link href={`/dashboard/sales/${r.saleId}/invoice`} className="text-primary underline-offset-2 hover:underline print:text-black print:no-underline">
                          {r.saleNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-2">
                        {r.customerName ?? t("walkIn")}
                        {r.phone ? <span className="block text-xs text-muted-foreground tabular-nums">{r.phone}</span> : null}
                      </td>
                      <td className="px-3 py-2 font-medium">{r.medicine}</td>
                      <td className="whitespace-nowrap px-3 py-2">{label(r.schedule)}</td>
                      <td className="whitespace-nowrap px-3 py-2">{r.batchNo ?? "-"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.qty}</td>
                      <td className={"px-3 py-2 " + (f.missingDoctor ? "rx-flag font-medium text-amber-700 dark:text-amber-300" : "")}>{f.missingDoctor ? t("missing") : r.doctorName}</td>
                      <td className={"px-3 py-2 " + (f.missingRegNo ? "rx-flag font-medium text-amber-700 dark:text-amber-300" : "")}>{f.missingRegNo ? t("missing") : r.doctorRegNo}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t("registerFootnote")}</p>
        </PrintSheet>
      )}
    </div>
  );
}
