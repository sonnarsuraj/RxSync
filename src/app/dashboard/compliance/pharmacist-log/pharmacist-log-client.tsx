"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PharmacistDutyChip } from "@/components/pharmacist-duty-chip";
import { startDuty, endDuty, deleteDuty } from "@/lib/actions/compliance";
import { CsvButton, EmptyState, PrintButton, PrintSheet, ReadOnlyNote } from "../compliance-ui";

export type DutyRow = { id: number; pharmacist_name: string; registration_no: string; started_at: string; ended_at: string | null };

const REG_KEY = "rxsync_pharmacist_reg";

const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

function duration(a: string, b: string | null) {
  const mins = Math.max(0, Math.round(((b ? Date.parse(b) : Date.now()) - Date.parse(a)) / 60000));
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}

function readReg(): string {
  try {
    return window.localStorage.getItem(REG_KEY) ?? "";
  } catch {
    return "";
  }
}

export function PharmacistLogClient({ rows, canWrite, defaultName, storeName }: { rows: DutyRow[]; canWrite: boolean; defaultName: string; storeName: string }) {
  const t = useTranslations("Compliance");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(defaultName);
  const [reg, setReg] = useState("");
  useEffect(() => {
    // Remembered on this device only; read after mount to keep server and client markup identical.
    queueMicrotask(() => setReg((cur) => cur || readReg()));
  }, []);
  const onDuty = rows.filter((r) => !r.ended_at);

  const errorText = (code: string) => (code === "alreadyOnDuty" ? t("errAlreadyOnDuty") : code === "invalidInput" ? t("errInvalid") : code === "forbidden" ? t("errForbidden") : t("errSave"));

  const start = () => {
    startTransition(async () => {
      const res = await startDuty({ pharmacistName: name, registrationNo: reg });
      if (!res.success) return void toast.error(errorText(res.error));
      try {
        window.localStorage.setItem(REG_KEY, reg.trim());
      } catch {
        /* storage blocked: just not remembered */
      }
      toast.success(t("dutyStarted"));
      router.refresh();
    });
  };
  const end = (id: number) =>
    startTransition(async () => {
      const res = await endDuty(id);
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("dutyEnded"));
      router.refresh();
    });
  const remove = (id: number) => {
    if (!window.confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const res = await deleteDuty(id);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}

      <section className="rounded-lg border border-border bg-card p-3 sm:p-4 print:hidden">
        <h2 className="text-sm font-semibold">{t("onDutyNow")}</h2>
        {onDuty.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">{t("nobodyOnDuty")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {onDuty.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <PharmacistDutyChip label={t("onDutyNow")} name={d.pharmacist_name} regNo={d.registration_no} />
                  <span className="text-xs text-muted-foreground">{t("since", { time: fmt(d.started_at) })}</span>
                </div>
                {canWrite ? (
                  <Button type="button" size="sm" variant="outline" className="gap-1.5 whitespace-nowrap max-sm:h-10" disabled={pending} onClick={() => end(d.id)}>
                    <LogOut className="h-4 w-4" />
                    {t("endDuty")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {canWrite ? (
          <form
            className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              start();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="duty-name" className="text-xs">{t("pharmacistName")}</Label>
              <Input id="duty-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required className="h-10" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="duty-reg" className="text-xs">{t("registrationNo")}</Label>
              <Input id="duty-reg" value={reg} onChange={(e) => setReg(e.target.value)} maxLength={60} required className="h-10" placeholder="MH-12345" />
            </div>
            <Button type="submit" disabled={pending || !name.trim() || !reg.trim()} className="h-10 whitespace-nowrap">
              {t("startDuty")}
            </Button>
          </form>
        ) : null}
      </section>

      <div className="rx-no-print flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h2 className="text-sm font-semibold">{t("history")}</h2>
        <div className="flex gap-2">
          <CsvButton
            filename="pharmacist-duty-log.csv"
            headers={[t("pharmacistName"), t("registrationNo"), t("colStarted"), t("colEnded"), t("colDuration")]}
            rows={rows.map((r) => [r.pharmacist_name, r.registration_no, fmt(r.started_at), r.ended_at ? fmt(r.ended_at) : "", duration(r.started_at, r.ended_at)])}
            disabled={rows.length === 0}
          />
          <PrintButton />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState>{t("dutyEmpty")}</EmptyState>
      ) : (
        <PrintSheet title={t("pharmacistLog")} storeName={storeName}>
          <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card print:rounded-none print:border-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("pharmacistName")}</th>
                  <th className="px-3 py-2 font-medium">{t("registrationNo")}</th>
                  <th className="px-3 py-2 font-medium">{t("colStarted")}</th>
                  <th className="px-3 py-2 font-medium">{t("colEnded")}</th>
                  <th className="px-3 py-2 font-medium">{t("colDuration")}</th>
                  {canWrite ? <th className="w-10 px-3 py-2 print:hidden" /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-medium">{r.pharmacist_name}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.registration_no}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{fmt(r.started_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{r.ended_at ? fmt(r.ended_at) : <span className="text-emerald-700 dark:text-emerald-300">{t("onDutyNow")}</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{duration(r.started_at, r.ended_at)}</td>
                    {canWrite ? (
                      <td className="px-1 py-1 print:hidden">
                        <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} className="h-10 w-10 text-destructive sm:h-8 sm:w-8" disabled={pending} onClick={() => remove(r.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PrintSheet>
      )}
    </div>
  );
}
