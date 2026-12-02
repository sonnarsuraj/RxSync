"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { lineCredit, type ReturnCandidate, type ReturnReason } from "@/lib/supplier-return";
import { createSupplierReturn } from "@/lib/actions/supplier-returns";

type Filter = ReturnReason | "all";
type Picked = { qty: string; credit: string };

const FILTERS: Filter[] = ["expired", "near_expiry", "non_moving", "all"];

export function SupplierReturnForm({
  suppliers,
  candidates,
  initialSupplierId,
}: {
  suppliers: { id: number; name: string }[];
  candidates: ReturnCandidate[];
  initialSupplierId: number | null;
}) {
  const t = useTranslations("SupplierReturn");
  const router = useRouter();
  const [supplierId, setSupplierId] = useState<number | null>(initialSupplierId);
  // Open on the first group that has something in it (a store with nothing expired shouldn't land on an empty list).
  const [filter, setFilter] = useState<Filter>(() => {
    const scope = initialSupplierId !== null ? candidates.filter((c) => c.lastSupplierId === initialSupplierId) : candidates;
    return (["expired", "near_expiry", "non_moving"] as const).find((f) => scope.some((c) => c.category === f)) ?? "all";
  });
  const [onlyThisSupplier, setOnlyThisSupplier] = useState(initialSupplierId !== null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Map<number, Picked>>(new Map());
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const byId = useMemo(() => new Map(candidates.map((c) => [c.batchId, c])), [candidates]);
  const scoped = useMemo(
    () => (onlyThisSupplier && supplierId ? candidates.filter((c) => c.lastSupplierId === supplierId) : candidates),
    [candidates, onlyThisSupplier, supplierId],
  );
  const counts = useMemo(() => {
    const out: Record<Filter, number> = { expired: 0, near_expiry: 0, non_moving: 0, other: 0, all: scoped.length };
    for (const c of scoped) out[c.category]++;
    return out;
  }, [scoped]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped.filter(
      (c) =>
        (filter === "all" || c.category === filter) &&
        (!q || c.name.toLowerCase().includes(q) || (c.company ?? "").toLowerCase().includes(q) || (c.batchNo ?? "").toLowerCase().includes(q)),
    );
  }, [scoped, filter, query]);

  const defaultPick = (c: ReturnCandidate): Picked => ({ qty: String(c.quantity), credit: c.unitCredit === null ? "" : String(c.unitCredit) });
  const toggle = (c: ReturnCandidate) =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(c.batchId)) next.delete(c.batchId);
      else next.set(c.batchId, defaultPick(c));
      return next;
    });
  const allShownPicked = shown.length > 0 && shown.every((c) => picked.has(c.batchId));
  const toggleAllShown = () =>
    setPicked((prev) => {
      const next = new Map(prev);
      if (allShownPicked) for (const c of shown) next.delete(c.batchId);
      else for (const c of shown) if (!next.has(c.batchId)) next.set(c.batchId, defaultPick(c));
      return next;
    });
  const update = (batchId: number, patch: Partial<Picked>) =>
    setPicked((prev) => {
      const cur = prev.get(batchId);
      if (!cur) return prev;
      const next = new Map(prev);
      next.set(batchId, { ...cur, ...patch });
      return next;
    });

  // Validate every picked line; the first problem is shown next to Save.
  const lines = [...picked.entries()].map(([batchId, p]) => {
    const c = byId.get(batchId)!;
    const qty = Number(p.qty);
    const credit = p.credit.trim() === "" ? NaN : Number(p.credit);
    let problem: string | null = null;
    if (!Number.isInteger(qty) || qty < 1) problem = t("errQty", { name: c.name });
    else if (qty > c.quantity) problem = t("errQtyStock", { name: c.name, n: c.quantity });
    else if (!Number.isFinite(credit) || credit < 0) problem = t("errCredit", { name: c.name });
    return { c, qty, credit, problem, amount: problem ? 0 : lineCredit(qty, credit) };
  });
  const total = Math.round(lines.reduce((s, l) => s + l.amount * 100, 0)) / 100;
  const firstProblem = !supplierId ? t("errSupplier") : lines.length === 0 ? t("errNothing") : lines.find((l) => l.problem)?.problem ?? null;

  const save = () => {
    if (firstProblem || !supplierId) return;
    startTransition(async () => {
      const res = await createSupplierReturn({
        supplierId,
        items: lines.map((l) => ({
          batchId: l.c.batchId,
          quantity: l.qty,
          unitCredit: l.credit,
          reason: l.c.category,
        })),
        note: note.trim() || undefined,
      });
      if (res.error || !res.id) {
        toast.error(t(`errors.${res.error ?? "saveFailed"}`));
        return;
      }
      toast.success(t("saved"));
      router.push(`/dashboard/credit-notes/supplier/${res.id}`);
    });
  };

  const filterLabel: Record<Filter, string> = {
    expired: t("filterExpired"),
    near_expiry: t("filterNearExpiry"),
    non_moving: t("filterNotSelling"),
    other: t("filterOther"),
    all: t("filterAll"),
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="sr-supplier" className="text-xs font-semibold">{t("supplier")}</Label>
          <select
            id="sr-supplier"
            value={supplierId ?? ""}
            onChange={(e) => {
              const v = Number(e.target.value) || null;
              setSupplierId(v);
              if (!v) setOnlyThisSupplier(false);
            }}
            className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
          >
            <option value="">{t("pickSupplier")}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {suppliers.length === 0 ? <p className="text-xs text-muted-foreground">{t("noSuppliers")}</p> : null}
        </div>
        <div className="flex flex-col justify-end gap-2">
          <label className={cn("flex items-center gap-2 text-sm", !supplierId && "opacity-50")}>
            <input
              type="checkbox"
              className="size-4 accent-primary"
              disabled={!supplierId}
              checked={onlyThisSupplier && !!supplierId}
              onChange={(e) => setOnlyThisSupplier(e.target.checked)}
            />
            {t("onlyThisSupplier")}
          </label>
          <p className="text-xs text-muted-foreground">{t("onlyThisSupplierHint")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("show")}>
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
              )}
            >
              {filterLabel[f]} ({counts[f]})
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="pl-9" />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-4 accent-primary" checked={allShownPicked} disabled={shown.length === 0} onChange={toggleAllShown} />
            {t("tickAll", { n: shown.length })}
          </label>
          <span className="text-xs text-muted-foreground">{t("pickedCount", { n: picked.size })}</span>
        </div>
        {shown.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t("nothingHere")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((c) => {
              const p = picked.get(c.batchId);
              const line = p ? lines.find((l) => l.c.batchId === c.batchId) : null;
              return (
                <li key={c.batchId} className={cn("flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center", p && "bg-primary/5")}>
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                    <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={!!p} onChange={() => toggle(c)} />
                    <span className="min-w-0">
                      <span className="block font-semibold leading-tight">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[c.company, c.batchNo ? `${t("batch")} ${c.batchNo}` : null].filter(Boolean).join(" · ")}
                      </span>
                      <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs">
                        <span className={cn(c.category === "expired" ? "font-semibold text-red-600 dark:text-red-400" : c.category === "near_expiry" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
                          {c.expiryDate ? `${t("expiry")} ${formatDate(c.expiryDate)}` : t("noExpiry")}
                          {c.category === "expired" ? ` · ${t("expiredTag")}` : ""}
                          {c.category === "non_moving" ? ` · ${t("notSellingTag")}` : ""}
                        </span>
                        <span className="text-muted-foreground">{t("inStock", { n: c.quantity })}</span>
                      </span>
                    </span>
                  </label>
                  {p ? (
                    <div className="flex flex-wrap items-end gap-2 pl-7 sm:pl-0">
                      <div className="grid gap-1">
                        <Label className="text-[11px] text-muted-foreground">{t("qty")}</Label>
                        <Input
                          inputMode="numeric"
                          value={p.qty}
                          onChange={(e) => update(c.batchId, { qty: e.target.value.replace(/[^\d]/g, "") })}
                          className="h-9 w-20"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label className="text-[11px] text-muted-foreground">{t("creditPerUnit")}</Label>
                        <Input
                          inputMode="decimal"
                          value={p.credit}
                          placeholder={t("creditNeeded")}
                          onChange={(e) => update(c.batchId, { credit: e.target.value.replace(/[^\d.]/g, "") })}
                          className="h-9 w-24"
                        />
                      </div>
                      <div className="min-w-20 pb-2 text-right text-sm font-semibold tabular-nums">{line && !line.problem ? formatCurrency(line.amount) : "—"}</div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("creditHint")}</p>

      <div className="sticky bottom-14 z-30 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-md sm:bottom-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder={t("notePlaceholder")} className="sm:max-w-sm" />
          <div className="flex flex-1 items-center justify-between gap-3 sm:justify-end">
            <div className="text-right">
              <p className="text-xs text-muted-foreground">{t("totalCredit", { n: lines.length })}</p>
              <p className="text-lg font-bold tabular-nums">{formatCurrency(total)}</p>
            </div>
            <Button onClick={save} disabled={pending || !!firstProblem} title={firstProblem ?? undefined}>
              {pending ? t("saving") : t("save")}
            </Button>
          </div>
        </div>
        {firstProblem && (lines.length > 0 || supplierId) ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{firstProblem}</p> : null}
      </div>
    </div>
  );
}
