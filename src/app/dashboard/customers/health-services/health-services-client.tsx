"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addHealthService, deleteHealthService } from "@/lib/actions/customers-plus";
import { toCsv } from "@/lib/compliance";
import { cn, formatCurrency } from "@/lib/utils";

export type HealthRow = {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  service_type: "bp" | "sugar" | "weight" | "temperature" | "other";
  reading: string | null;
  charged_amount: number;
  recorded_at: string;
};

const TYPES = ["bp", "sugar", "weight", "temperature", "other"] as const;
const dayKeyOf = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10);
const timeFmt = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const dayFmt = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "short" });
const optionLabel = (c: { name: string; phone: string | null }) => (c.phone ? `${c.name} · ${c.phone}` : c.name);

export function HealthServicesClient({
  rows,
  customers,
  todayKey,
  canDelete,
}: {
  rows: HealthRow[];
  customers: { id: number; name: string; phone: string | null }[];
  todayKey: string;
  canDelete: boolean;
}) {
  const t = useTranslations("CustomersPlus");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [type, setType] = useState<(typeof TYPES)[number]>("bp");
  const [who, setWho] = useState("");
  const [reading, setReading] = useState("");
  const [charge, setCharge] = useState("");

  const picked = useMemo(() => customers.find((c) => optionLabel(c) === who.trim()) ?? null, [customers, who]);
  const days = useMemo(() => {
    const map = new Map<string, HealthRow[]>();
    for (const r of rows) {
      const k = dayKeyOf(r.recorded_at);
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()];
  }, [rows]);
  const todayRows = rows.filter((r) => dayKeyOf(r.recorded_at) === todayKey);
  const todayTotal = Math.round(todayRows.reduce((s, r) => s + r.charged_amount, 0) * 100) / 100;

  const errorText = (c: string) => (c === "needCustomer" ? t("errNeedCustomer") : c === "forbidden" ? t("errForbidden") : c === "invalidInput" ? t("errInvalid") : t("errSave"));

  const submit = () =>
    startTransition(async () => {
      const res = await addHealthService({
        customerId: picked?.id ?? null,
        customerName: picked ? undefined : who.trim(),
        serviceType: type,
        reading,
        chargedAmount: Number(charge || 0),
      });
      if (!res.success) return void toast.error(errorText(res.error));
      toast.success(t("healthSaved"));
      setWho("");
      setReading("");
      setCharge("");
      router.refresh();
    });

  const remove = (id: number) => {
    if (!window.confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const res = await deleteHealthService(id);
      if (!res.success) return void toast.error(errorText(res.error));
      router.refresh();
    });
  };

  const downloadCsv = () => {
    const csv = toCsv(
      [t("colDate"), t("colTime"), t("colCustomer"), t("colService"), t("colReading"), t("colCharged")],
      rows.map((r) => [dayKeyOf(r.recorded_at), timeFmt(r.recorded_at), r.customer_name ?? "", t(`svc_${r.service_type}`), r.reading ?? "", r.charged_amount]),
    );
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "health-services.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const canSave = who.trim().length > 0 && Number(charge || 0) >= 0;

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) submit();
        }}
      >
        <div role="radiogroup" aria-label={t("colService")} className="flex flex-wrap gap-1.5">
          {TYPES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={type === s}
              onClick={() => setType(s)}
              className={cn(
                "inline-flex h-10 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium",
                type === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted",
              )}
            >
              {t(`svc_${s}`)}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem_8rem_auto] sm:items-end">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hs-who" className="text-xs">{t("colCustomer")}</Label>
            <Input id="hs-who" list="hs-customers" value={who} onChange={(e) => setWho(e.target.value)} maxLength={140} placeholder={t("customerPlaceholder")} className="h-11 sm:h-10" />
            <datalist id="hs-customers">
              {customers.map((c) => (
                <option key={c.id} value={optionLabel(c)} />
              ))}
            </datalist>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hs-reading" className="text-xs">{t("colReading")}</Label>
            <Input id="hs-reading" value={reading} onChange={(e) => setReading(e.target.value)} maxLength={60} placeholder={type === "bp" ? "120/80" : type === "sugar" ? "110 mg/dL" : ""} className="h-11 sm:h-10" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="hs-charge" className="text-xs">{t("colCharged")}</Label>
            <Input id="hs-charge" type="number" inputMode="decimal" min="0" step="0.01" value={charge} onChange={(e) => setCharge(e.target.value)} placeholder="0" className="h-11 tabular-nums sm:h-10" />
          </div>
          <Button type="submit" disabled={pending || !canSave} loading={pending} className="h-11 whitespace-nowrap sm:h-10">
            {t("healthAdd")}
          </Button>
        </div>
        {who.trim() && !picked ? <p className="text-xs text-muted-foreground">{t("freeTextNote")}</p> : null}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          {t("todayRevenue")}: <span className="font-semibold tabular-nums">{formatCurrency(todayTotal)}</span>{" "}
          <span className="text-muted-foreground">({t("todayCount", { count: todayRows.length })})</span>
        </p>
        <Button type="button" variant="outline" size="sm" className="gap-1.5 whitespace-nowrap max-sm:h-10" disabled={rows.length === 0} onClick={downloadCsv}>
          <Download className="h-4 w-4" />
          {t("exportCsv")}
        </Button>
      </div>

      {days.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t("healthEmpty")}</p>
      ) : (
        days.map(([day, list]) => (
          <section key={day} className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-2 text-sm">
              <span className="font-medium">{day === todayKey ? t("todayLabel") : dayFmt(day)}</span>
              <span className="tabular-nums text-muted-foreground">{formatCurrency(Math.round(list.reduce((s, r) => s + r.charged_amount, 0) * 100) / 100)}</span>
            </div>
            <ul className="divide-y divide-border">
              {list.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">
                      <span className="font-medium">{r.customer_name ?? "-"}</span>{" "}
                      <span className="text-muted-foreground">· {t(`svc_${r.service_type}`)}</span>
                      {r.reading ? <span className="font-semibold tabular-nums"> · {r.reading}</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">{timeFmt(r.recorded_at)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-sm font-medium tabular-nums">{r.charged_amount > 0 ? formatCurrency(r.charged_amount) : t("free")}</span>
                    {canDelete ? (
                      <Button type="button" variant="ghost" size="icon" aria-label={t("delete")} className="h-10 w-10 text-destructive sm:h-8 sm:w-8" disabled={pending} onClick={() => remove(r.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
