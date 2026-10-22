"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ClipboardList, Loader2, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createPurchaseOrders } from "@/lib/actions/orders";
import {
  DEFAULT_LEAD_DAYS,
  DEFAULT_SAFETY_DAYS,
  buildReorderRows,
  formatQty,
  groupBySupplier,
  type OpenShortbook,
  type ReorderMedicine,
  type ReorderRow,
  type SoldTotals,
} from "@/lib/reorder";
import { cn } from "@/lib/utils";

export type SupplierOption = { id: number; name: string };
export type OpenShortbookRow = OpenShortbook;

function num(v: string, fallback: number) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function ReorderTab({
  medicines,
  sold,
  shortbook,
  suppliers,
  loadFailed,
}: {
  medicines: ReorderMedicine[];
  sold: SoldTotals[];
  shortbook: OpenShortbook[];
  suppliers: SupplierOption[];
  loadFailed: boolean;
}) {
  const t = useTranslations("Orders");
  const router = useRouter();
  const [lead, setLead] = useState(String(DEFAULT_LEAD_DAYS));
  const [safety, setSafety] = useState(String(DEFAULT_SAFETY_DAYS));
  const [onlyNeeded, setOnlyNeeded] = useState(true);
  const [qtyOverride, setQtyOverride] = useState<Record<string, string>>({});
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set());
  const [supplierOverride, setSupplierOverride] = useState<Record<string, number>>({});
  const [pending, startTransition] = useTransition();

  const supplierName = useMemo(() => {
    const map = new Map(suppliers.map((s) => [s.id, s.name]));
    return (id: number) => map.get(id) ?? `#${id}`;
  }, [suppliers]);

  const rows = useMemo(
    () => buildReorderRows(medicines, sold, shortbook, num(lead, DEFAULT_LEAD_DAYS), num(safety, DEFAULT_SAFETY_DAYS)),
    [medicines, sold, shortbook, lead, safety],
  );

  // Rows the user chose to put under another supplier move groups.
  const effectiveRows = useMemo(
    () => rows.map((r) => (supplierOverride[r.key] != null ? { ...r, supplierId: supplierOverride[r.key] } : r)),
    [rows, supplierOverride],
  );
  const groups = useMemo(() => groupBySupplier(effectiveRows, onlyNeeded, supplierName), [effectiveRows, onlyNeeded, supplierName]);

  function qtyFor(r: ReorderRow): number {
    const raw = qtyOverride[r.key];
    if (raw === undefined) return r.suggestedQty;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  const chosen = useMemo(() => {
    const out: Array<{ row: ReorderRow; qty: number }> = [];
    for (const g of groups)
      for (const r of g.rows) {
        if (unchecked.has(r.key)) continue;
        const qty = qtyFor(r);
        if (qty > 0) out.push({ row: r, qty });
      }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, unchecked, qtyOverride]);

  const neededCount = rows.filter((r) => r.suggestedQty > 0).length;
  const supplierCount = new Set(chosen.map((c) => c.row.supplierId)).size;

  function toggle(key: string) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleGroup(keys: string[], on: boolean) {
    setUnchecked((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (on) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  }

  function create() {
    if (chosen.length === 0) return;
    const bySupplier = new Map<number | null, typeof chosen>();
    for (const c of chosen) {
      const list = bySupplier.get(c.row.supplierId) ?? [];
      list.push(c);
      bySupplier.set(c.row.supplierId, list);
    }
    startTransition(async () => {
      const res = await createPurchaseOrders({
        groups: [...bySupplier.entries()].map(([supplierId, items]) => ({
          supplierId,
          items: items.map(({ row, qty }) => ({
            medicineId: row.medicineId,
            itemName: row.name,
            quantity: qty,
            rate: row.rate,
            shortbookId: row.medicineId == null ? Number(row.key.slice(2)) : null,
          })),
        })),
      });
      if (res.error && !res.created?.length) {
        toast.error(t(`errors.${res.error}` as never));
        return;
      }
      if (res.error) toast.error(t(`errors.${res.error}` as never));
      else toast.success(t("reorder.created", { count: res.created?.length ?? 0 }));
      const first = res.created?.[0];
      router.push(res.created && res.created.length === 1 && first ? `/dashboard/orders?tab=orders&po=${first.id}` : "/dashboard/orders?tab=orders");
    });
  }

  return (
    <div className="flex flex-col gap-4 pb-24 sm:pb-0">
      <p className="text-sm text-muted-foreground">{t("reorder.intro")}</p>

      {loadFailed ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center text-sm font-medium text-destructive">{t("loadFailed")}</p>
      ) : null}

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ro-lead">{t("reorder.leadDays")}</Label>
          <Input id="ro-lead" type="number" inputMode="numeric" min="0" max="120" value={lead} className="h-11 w-24 text-base tabular-nums sm:h-9 sm:text-sm" onChange={(e) => setLead(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ro-safety">{t("reorder.safetyDays")}</Label>
          <Input id="ro-safety" type="number" inputMode="numeric" min="0" max="120" value={safety} className="h-11 w-24 text-base tabular-nums sm:h-9 sm:text-sm" onChange={(e) => setSafety(e.target.value)} />
        </div>
        <label className="flex h-11 cursor-pointer items-center gap-2 text-sm sm:h-9">
          <input type="checkbox" className="size-5 accent-[var(--primary)] sm:size-4" checked={onlyNeeded} onChange={(e) => setOnlyNeeded(e.target.checked)} />
          <span>{t("reorder.onlyNeeded", { count: neededCount })}</span>
        </label>
        {Object.keys(qtyOverride).length > 0 || unchecked.size > 0 || Object.keys(supplierOverride).length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            className="h-11 whitespace-nowrap sm:h-9"
            onClick={() => {
              setQtyOverride({});
              setUnchecked(new Set());
              setSupplierOverride({});
            }}
          >
            {t("reorder.reset")}
          </Button>
        ) : null}
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">{t("reorder.formula", { lead: num(lead, DEFAULT_LEAD_DAYS), safety: num(safety, DEFAULT_SAFETY_DAYS) })}</p>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-card px-4 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-muted">
            <PackageCheck className="size-7 text-muted-foreground" />
          </span>
          <p className="text-base font-semibold">{t("reorder.emptyTitle")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("reorder.emptyBody")}</p>
        </div>
      ) : (
        groups.map((g) => {
          const keys = g.rows.map((r) => r.key);
          const allOn = keys.every((k) => !unchecked.has(k));
          return (
            <section key={g.supplierId ?? "none"} className="overflow-hidden rounded-xl border border-border bg-card">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold">{g.supplierId == null ? t("reorder.unassigned") : supplierName(g.supplierId)}</h2>
                  <p className="text-xs text-muted-foreground">{t("reorder.itemsCount", { count: g.rows.length })}</p>
                </div>
                <div className="flex items-center gap-3">
                  {g.supplierId == null && suppliers.length > 0 ? (
                    <select
                      aria-label={t("reorder.assignSupplier")}
                      className="h-10 max-w-[11rem] rounded-lg border border-input bg-card px-2 text-sm"
                      value=""
                      onChange={(e) => {
                        const id = Number(e.target.value);
                        if (!id) return;
                        setSupplierOverride((prev) => ({ ...prev, ...Object.fromEntries(keys.map((k) => [k, id])) }));
                      }}
                    >
                      <option value="">{t("reorder.assignSupplier")}</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <label className="flex h-10 cursor-pointer items-center gap-2 text-xs font-medium whitespace-nowrap">
                    <input type="checkbox" className="size-5 accent-[var(--primary)] sm:size-4" checked={allOn} onChange={(e) => toggleGroup(keys, e.target.checked)} />
                    {t("reorder.selectAll")}
                  </label>
                </div>
              </header>
              <ul className="divide-y divide-border">
                {g.rows.map((r) => {
                  const on = !unchecked.has(r.key);
                  const urgent = r.daysLeft != null && r.daysLeft < 3;
                  return (
                    <li key={r.key} className={cn("flex items-center gap-3 px-4 py-3", !on && "opacity-60")}>
                      <input
                        type="checkbox"
                        aria-label={t("reorder.select", { name: r.name })}
                        className="size-5 shrink-0 accent-[var(--primary)]"
                        checked={on}
                        onChange={() => toggle(r.key)}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{r.name}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {t("reorder.statLine", { onHand: formatQty(r.onHand), daily: formatQty(Math.round(r.velocity * 10) / 10) })}
                          {r.daysLeft != null ? (
                            <span className={cn("ml-1 font-medium", urgent && "text-amber-700 dark:text-amber-400")}> · {t("reorder.daysLeft", { days: formatQty(r.daysLeft) })}</span>
                          ) : null}
                          {r.shortbookQty > 0 ? <span className="ml-1">· {t("reorder.inShortbook", { qty: formatQty(r.shortbookQty) })}</span> : null}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={t("reorder.qtyFor", { name: r.name })}
                          className="h-11 w-20 text-right text-base tabular-nums sm:h-9 sm:text-sm"
                          value={qtyOverride[r.key] ?? String(r.suggestedQty)}
                          onChange={(e) => setQtyOverride((prev) => ({ ...prev, [r.key]: e.target.value }))}
                        />
                        {r.unitLabel ? <span className="hidden text-xs text-muted-foreground sm:inline">{r.unitLabel}</span> : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      {groups.length > 0 ? (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] sm:static sm:z-auto sm:rounded-xl sm:border sm:px-4 sm:shadow-none">
          <p className="min-w-0 text-sm text-muted-foreground">{t("reorder.summary", { items: chosen.length, suppliers: supplierCount })}</p>
          <Button type="button" size="lg" className="shrink-0 whitespace-nowrap" disabled={chosen.length === 0 || pending} onClick={create}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
            {t("reorder.createPos", { count: supplierCount })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
