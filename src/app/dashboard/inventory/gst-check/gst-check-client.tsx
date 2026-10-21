"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, Info, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { updateMedicineGstRates } from "@/lib/actions/medicines";
import { cn } from "@/lib/utils";

export type GstCheckRow = {
  id: number;
  name: string;
  company: string | null;
  hsn: string | null;
  rate: number;
  suggested: 5 | null;
};

type Counts = { total: number; zero: number; five: number; eighteen: number };

export function GstCheckClient({ rows, counts }: { rows: GstCheckRow[]; counts: Counts }) {
  const t = useTranslations("GstCheck");
  const router = useRouter();
  const probable = useMemo(() => rows.filter((r) => r.suggested !== null && r.rate !== r.suggested), [rows]);
  const [view, setView] = useState<"probable" | "all">(probable.length > 0 ? "probable" : "all");
  const [query, setQuery] = useState("");
  // Pre-selected: exactly the ones the HSN says should be 5% but aren't. Everything else is opt-in.
  const [selected, setSelected] = useState<Set<number>>(() => new Set(probable.map((r) => r.id)));
  const [rate, setRate] = useState(5);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isApplying, startApply] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (view === "probable" ? probable : rows).filter(
      (r) => !q || r.name.toLowerCase().includes(q) || (r.company ?? "").toLowerCase().includes(q) || (r.hsn ?? "").includes(q),
    );
  }, [view, probable, rows, query]);

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function apply() {
    startApply(async () => {
      const res = await updateMedicineGstRates([...selected], rate);
      if (res.error) {
        toast.error(t("failed"));
        return;
      }
      toast.success(t("applied", { count: res.updated ?? 0, rate }));
      setConfirmOpen(false);
      setSelected(new Set());
      router.refresh();
    });
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card px-4 py-12 text-center">
        <CheckCircle2 className="size-8 text-success" />
        <p className="font-semibold">{t("allGoodTitle")}</p>
        <p className="max-w-md text-sm text-muted-foreground">{t("allGoodBody", { zero: counts.zero })}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3 rounded-xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-4">
        <Info className="mt-0.5 size-5 shrink-0 text-warning" />
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-semibold">{t("whyTitle")}</p>
          <p className="text-muted-foreground">{t("whyText")}</p>
          <p className="text-muted-foreground">{t("nilNote")}</p>
          <p className="text-xs text-muted-foreground">{t("pastBills")}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("summary", { total: counts.total, zero: counts.zero, five: counts.five, eighteen: counts.eighteen })}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["probable", "all"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-xs font-semibold",
                view === v ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {v === "probable" ? t("filterProbable", { count: probable.length }) : t("filterAll", { count: rows.length })}
            </button>
          ))}
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="h-9 pl-9" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button type="button" variant="outline" size="xs" onClick={() => setSelected((prev) => new Set([...prev, ...visible.map((r) => r.id)]))}>
            {t("selectVisible", { count: visible.length })}
          </Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => setSelected(new Set())}>
            {t("clear")}
          </Button>
          <span className="text-muted-foreground">{t("selectedCount", { count: selected.size })}</span>
        </div>

        <div className="max-h-[60vh] overflow-y-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/80 text-xs text-muted-foreground backdrop-blur">
              <tr>
                <th className="w-10 px-3 py-2" />
                <th className="px-3 py-2 text-left font-medium">{t("colMedicine")}</th>
                <th className="hidden px-3 py-2 text-left font-medium sm:table-cell">{t("colHsn")}</th>
                <th className="px-3 py-2 text-center font-medium">{t("colNow")}</th>
                <th className="px-3 py-2 text-center font-medium">{t("colSuggested")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className="border-t border-border/60 hover:bg-muted/30">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                      aria-label={r.name}
                      className="size-4 cursor-pointer accent-primary"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-medium">{r.name}</p>
                    {r.company ? <p className="text-xs text-muted-foreground">{r.company}</p> : null}
                  </td>
                  <td className="hidden px-3 py-2 font-mono text-xs text-muted-foreground sm:table-cell">{r.hsn || t("noHsn")}</td>
                  <td className="px-3 py-2 text-center">
                    <Badge variant={r.rate === 0 ? "destructive" : "secondary"}>{r.rate}%</Badge>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {r.suggested !== null ? <Badge variant="success">{r.suggested}%</Badge> : <span className="text-xs text-muted-foreground">—</span>}
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-sm text-muted-foreground">
                    {t("noMatches")}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sticky bottom-14 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-md sm:bottom-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("applyTo")}</span>
          <select
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm font-semibold"
          >
            <option value={5}>5%</option>
            <option value={18}>18%</option>
            <option value={0}>0%</option>
          </select>
        </label>
        <Button type="button" disabled={selected.size === 0} onClick={() => setConfirmOpen(true)}>
          {t("apply", { count: selected.size })}
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={(open) => !isApplying && setConfirmOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("confirmTitle", { count: selected.size, rate })}</DialogTitle>
            <DialogDescription>{t("confirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isApplying} onClick={() => setConfirmOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" disabled={isApplying} loading={isApplying} onClick={apply}>
              {t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
