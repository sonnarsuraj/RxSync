"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, Thermometer, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addFridgeReading, deleteFridgeReading } from "@/lib/actions/compliance";
import { FRIDGE_MAX_C, FRIDGE_MIN_C, fridgeDailySeries, tempStatus, type TempStatus } from "@/lib/compliance";
import { useInView } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { EmptyState, PrintButton, PrintSheet, ReadOnlyNote, CsvButton } from "../compliance-ui";

export type FridgeReading = { id: number; recorded_at: string; temperature_c: number; location: string; recorded_by: string | null };

const BADGE: Record<TempStatus, "success" | "warning" | "destructive"> = { ok: "success", warn: "warning", alert: "destructive" };
const timeFmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const dateTimeFmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });
const dayKeyOf = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10);

export function FridgeLogClient({ rows, todayKey, canWrite, defaultBy, storeName }: { rows: FridgeReading[]; todayKey: string; canWrite: boolean; defaultBy: string; storeName: string }) {
  const t = useTranslations("Compliance");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [temp, setTemp] = useState("");
  const [location, setLocation] = useState("Main fridge");
  const [by, setBy] = useState(defaultBy);
  const [when, setWhen] = useState("");

  const today = useMemo(() => rows.filter((r) => dayKeyOf(r.recorded_at) === todayKey), [rows, todayKey]);
  const series = useMemo(() => fridgeDailySeries(rows, todayKey, 14), [rows, todayKey]);
  const locations = useMemo(() => Array.from(new Set(["Main fridge", ...rows.map((r) => r.location)])), [rows]);
  const outToday = today.filter((r) => tempStatus(r.temperature_c) !== "ok").length;

  const tempNum = Number(temp);
  const tempValid = temp.trim() !== "" && Number.isFinite(tempNum) && tempNum >= -50 && tempNum <= 60;
  const preview = tempValid ? tempStatus(tempNum) : null;

  const errorText = (code: string) => (code === "invalidInput" ? t("errInvalid") : code === "futureDate" ? t("errFuture") : code === "forbidden" ? t("errForbidden") : t("errSave"));

  const submit = () => {
    startTransition(async () => {
      const res = await addFridgeReading({ temperatureC: tempNum, location, recordedBy: by, recordedAt: when });
      if (!res.success) return void toast.error(errorText(res.error));
      if (res.outOfRange) toast.warning(t("outOfRangeToast", { min: FRIDGE_MIN_C, max: FRIDGE_MAX_C }));
      else toast.success(t("saved"));
      setTemp("");
      setWhen("");
      router.refresh();
    });
  };
  const remove = (id: number) => {
    if (!window.confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const res = await deleteFridgeReading(id);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {!canWrite ? <ReadOnlyNote /> : null}

      {canWrite ? (
        <form
          className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-[10rem_1fr_1fr_12rem_auto] lg:items-end print:hidden"
          onSubmit={(e) => {
            e.preventDefault();
            if (tempValid) submit();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fr-temp" className="text-xs">{t("temperature")} (°C)</Label>
            <div className="relative">
              <Input
                id="fr-temp"
                type="number"
                inputMode="decimal"
                step="0.1"
                min={-50}
                max={60}
                value={temp}
                onChange={(e) => setTemp(e.target.value)}
                required
                className={cn(
                  "h-12 text-lg font-semibold tabular-nums",
                  preview === "alert" && "border-red-400 text-red-700 dark:text-red-300",
                  preview === "warn" && "border-amber-400 text-amber-800 dark:text-amber-300",
                )}
              />
            </div>
            {preview && preview !== "ok" ? (
              <p className={cn("flex items-center gap-1 text-xs font-medium", preview === "alert" ? "text-red-700 dark:text-red-300" : "text-amber-800 dark:text-amber-300")}>
                <AlertTriangle className="h-3.5 w-3.5" />
                {t("outOfRange", { min: FRIDGE_MIN_C, max: FRIDGE_MAX_C })}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fr-loc" className="text-xs">{t("fridgeLocation")}</Label>
            <Input id="fr-loc" list="fr-locs" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} required className="h-12 sm:h-10" />
            <datalist id="fr-locs">
              {locations.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fr-by" className="text-xs">{t("recordedBy")}</Label>
            <Input id="fr-by" value={by} onChange={(e) => setBy(e.target.value)} maxLength={120} className="h-12 sm:h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fr-when" className="text-xs">{t("recordedAtOptional")}</Label>
            <Input id="fr-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-12 sm:h-10" />
          </div>
          <Button type="submit" disabled={pending || !tempValid || !location.trim()} loading={pending} className="h-12 whitespace-nowrap sm:col-span-2 lg:col-span-1 lg:h-10">
            {t("addReading")}
          </Button>
        </form>
      ) : null}

      <section className="rounded-lg border border-border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("todayReadings")}</h2>
          {outToday > 0 ? <Badge variant="warning">{t("outOfRangeCount", { count: outToday })}</Badge> : null}
        </div>
        {today.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("noReadingsToday")}</p>
        ) : (
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {today.map((r) => {
              const st = tempStatus(r.temperature_c);
              return (
                <li
                  key={r.id}
                  className={cn(
                    "rounded-lg border px-3 py-2",
                    st === "ok" && "border-border",
                    st === "warn" && "border-amber-300 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10",
                    st === "alert" && "border-red-300 bg-red-50 dark:border-red-400/30 dark:bg-red-400/10",
                  )}
                >
                  <p className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
                    <Thermometer className="h-4 w-4 text-muted-foreground" aria-hidden />
                    {r.temperature_c.toFixed(1)}°C
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {timeFmt(r.recorded_at)} · {r.location}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-border bg-card p-3 sm:p-4">
        <h2 className="mb-2 text-sm font-semibold">{t("chart14")}</h2>
        <FridgeChart series={series} />
      </section>

      <div className="rx-no-print flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h2 className="text-sm font-semibold">{t("recentReadings")}</h2>
        <div className="flex gap-2">
          <CsvButton
            filename="fridge-temperature-log.csv"
            headers={[t("colDate"), t("temperature"), t("fridgeLocation"), t("recordedBy")]}
            rows={rows.map((r) => [dateTimeFmt(r.recorded_at), r.temperature_c, r.location, r.recorded_by ?? ""])}
            disabled={rows.length === 0}
          />
          <PrintButton />
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState>{t("fridgeEmpty")}</EmptyState>
      ) : (
        <PrintSheet title={t("fridgeLog")} subtitle={t("last14")} storeName={storeName}>
          <div className="rx-scroll overflow-x-auto rounded-lg border border-border bg-card print:rounded-none print:border-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">{t("colDate")}</th>
                  <th className="px-3 py-2 font-medium">{t("temperature")}</th>
                  <th className="px-3 py-2 font-medium">{t("fridgeLocation")}</th>
                  <th className="px-3 py-2 font-medium">{t("recordedBy")}</th>
                  {canWrite ? <th className="w-10 px-3 py-2 print:hidden" /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.slice(0, 200).map((r) => {
                  const st = tempStatus(r.temperature_c);
                  return (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{dateTimeFmt(r.recorded_at)}</td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <Badge variant={BADGE[st]} className={st === "ok" ? "" : "rx-flag"}>{r.temperature_c.toFixed(1)}°C</Badge>
                      </td>
                      <td className="px-3 py-2">{r.location}</td>
                      <td className="px-3 py-2">{r.recorded_by ?? "-"}</td>
                      {canWrite ? (
                        <td className="px-1 py-1 print:hidden">
                          <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} className="h-10 w-10 text-destructive sm:h-8 sm:w-8" disabled={pending} onClick={() => remove(r.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </PrintSheet>
      )}
    </div>
  );
}

function FridgeChart({ series }: { series: ReturnType<typeof fridgeDailySeries> }) {
  const t = useTranslations("Compliance");
  const [ref, inView] = useInView<HTMLDivElement>(0.2);
  const play = inView ? "rx-play" : "";
  const W = 640;
  const H = 230;
  const pad = { l: 34, r: 12, t: 12, b: 28 };
  const vals = series.flatMap((d) => (d.min == null || d.max == null ? [] : [d.min, d.max]));
  const lo = Math.min(0, ...vals) - 1;
  const hi = Math.max(12, ...vals) + 1;
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, series.length - 1);
  const y = (v: number) => pad.t + ((hi - v) * (H - pad.t - pad.b)) / (hi - lo);
  const pts = series.flatMap((d, i) => (d.avg == null ? [] : [{ i, d, cx: x(i), cy: y(d.avg) }]));
  const line = pts.map((p) => `${p.cx},${p.cy}`).join(" ");
  const ticks = Array.from(new Set([Math.ceil(lo), FRIDGE_MIN_C, 5, FRIDGE_MAX_C, Math.floor(hi)])).filter((v) => v >= lo && v <= hi);

  if (pts.length === 0) return <p className="text-sm text-muted-foreground">{t("noChartData")}</p>;

  return (
    <div ref={ref} className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t("chart14")}>
        <rect x={pad.l} y={y(FRIDGE_MAX_C)} width={W - pad.l - pad.r} height={y(FRIDGE_MIN_C) - y(FRIDGE_MAX_C)} className="fill-emerald-500/10" />
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="stroke-border" strokeDasharray={v === FRIDGE_MIN_C || v === FRIDGE_MAX_C ? "4 3" : "1 4"} />
            <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">
              {v}
            </text>
          </g>
        ))}
        {pts.map((p) => (
          <line
            key={`r${p.i}`}
            x1={p.cx}
            x2={p.cx}
            y1={y(p.d.max!)}
            y2={y(p.d.min!)}
            strokeWidth="6"
            strokeLinecap="round"
            className={cn("rx-fade", play, tempStatus(p.d.min!) !== "ok" || tempStatus(p.d.max!) !== "ok" ? "stroke-amber-400/60" : "stroke-emerald-500/30")}
            style={{ ["--rx-delay" as string]: `${p.i * 40}ms` }}
          />
        ))}
        <polyline points={line} pathLength={1} fill="none" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className={cn("rx-line stroke-primary", play)} />
        {pts.map((p) => {
          const st = tempStatus(p.d.avg!);
          return (
            <circle
              key={`d${p.i}`}
              cx={p.cx}
              cy={p.cy}
              r="4"
              className={cn("rx-dot", play, st === "ok" ? "fill-primary" : st === "warn" ? "fill-amber-500" : "fill-red-600")}
              style={{ ["--rx-delay" as string]: `${700 + p.i * 40}ms` }}
            >
              <title>{`${p.d.day}: ${p.d.min}-${p.d.max}°C (avg ${p.d.avg})`}</title>
            </circle>
          );
        })}
        {series.map((d, i) =>
          i % 2 === (series.length - 1) % 2 ? (
            <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
              {d.day.slice(8, 10)}/{d.day.slice(5, 7)}
            </text>
          ) : null,
        )}
      </svg>
      <p className="mt-1 text-[0.6875rem] text-muted-foreground">{t("chartLegend", { min: FRIDGE_MIN_C, max: FRIDGE_MAX_C })}</p>
    </div>
  );
}
