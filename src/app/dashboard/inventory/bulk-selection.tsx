"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bulkUpdateMedicines } from "@/lib/actions/corrections";

// The inventory table itself stays a server component; this context lets
// its server-rendered rows host small client checkboxes, with one shared
// selection that the sticky action bar reads.
type SelectionCtx = {
  allIds: number[];
  selected: Set<number>;
  toggle: (id: number) => void;
  toggleAll: () => void;
  clear: () => void;
};

const Ctx = createContext<SelectionCtx | null>(null);

function useSelection() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSelection must be used inside BulkSelectionProvider");
  return ctx;
}

export function BulkSelectionProvider({ allIds, children }: { allIds: number[]; children: React.ReactNode }) {
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const value: SelectionCtx = {
    allIds,
    // Drop ids no longer on the page (after a search/refresh) so the count
    // and the bulk action never include rows the user can't see.
    selected: new Set([...selected].filter((id) => allIds.includes(id))),
    toggle: (id) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    toggleAll: () =>
      setSelected((prev) => (allIds.every((id) => prev.has(id)) ? new Set() : new Set(allIds))),
    clear: () => setSelected(new Set()),
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function SelectAllCheckbox() {
  const t = useTranslations("Corrections");
  const { allIds, selected, toggleAll } = useSelection();
  const all = allIds.length > 0 && allIds.every((id) => selected.has(id));
  return (
    <input
      type="checkbox"
      aria-label={t("selectAll")}
      checked={all}
      onChange={toggleAll}
      className="h-4 w-4 cursor-pointer accent-primary"
    />
  );
}

export function RowSelectCheckbox({ id, label }: { id: number; label: string }) {
  const { selected, toggle } = useSelection();
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={selected.has(id)}
      onChange={() => toggle(id)}
      className="h-4 w-4 cursor-pointer accent-primary"
    />
  );
}

type Mode = null | "gst" | "price";

export function BulkActionBar() {
  const t = useTranslations("Corrections");
  const router = useRouter();
  const { selected, clear } = useSelection();
  const [mode, setMode] = useState<Mode>(null);
  const [gst, setGst] = useState<"0" | "5" | "18">("5");
  const [percent, setPercent] = useState("");
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (selected.size === 0) return null;
  const ids = [...selected];

  function run(input: Parameters<typeof bulkUpdateMedicines>[0]) {
    startTransition(async () => {
      const res = await bulkUpdateMedicines(input);
      if (res.error) {
        toast.error(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.saveFailed"));
        return;
      }
      if ((res.updated ?? 0) > 0 || !res.skippedWithStock) toast.success(t("bulkUpdated", { count: res.updated ?? 0 }));
      if (res.skippedWithStock) toast.warning(t("bulkSkippedStock", { count: res.skippedWithStock }), { duration: 8000 });
      if (res.capped) toast.info(t("bulkPriceCapped", { count: res.capped }), { duration: 8000 });
      setMode(null);
      setPercent("");
      setConfirmDeactivate(false);
      clear();
      router.refresh();
    });
  }

  const pct = Number(percent);
  const pctValid = percent.trim() !== "" && Number.isFinite(pct) && pct !== 0 && pct >= -90 && pct <= 200;

  return (
    <div className="sticky top-2 z-30 mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-card px-3 py-2 shadow-sm">
      <span className="text-sm font-semibold">{t("selectedCount", { count: selected.size })}</span>

      {mode === null && !confirmDeactivate ? (
        <>
          <Button size="sm" variant="outline" onClick={() => setMode("price")} disabled={isPending}>
            {t("bulkChangePrice")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setMode("gst")} disabled={isPending}>
            {t("bulkSetGst")}
          </Button>
          <Button size="sm" variant="outline" className="text-destructive" onClick={() => setConfirmDeactivate(true)} disabled={isPending}>
            {t("bulkDeactivate")}
          </Button>
        </>
      ) : null}

      {mode === "price" ? (
        <>
          <Input
            type="number"
            step="0.5"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            placeholder={t("bulkPricePlaceholder")}
            className="h-8 w-40"
            autoFocus
          />
          <span className="text-xs text-muted-foreground">{t("bulkPriceHint")}</span>
          <Button size="sm" disabled={!pctValid || isPending} onClick={() => run({ action: "price_percent", ids, value: pct })}>
            {t("apply")}
          </Button>
        </>
      ) : null}

      {mode === "gst" ? (
        <>
          <select
            value={gst}
            onChange={(e) => setGst(e.target.value as "0" | "5" | "18")}
            aria-label={t("bulkSetGst")}
            className="h-8 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="0">0%</option>
            <option value="5">5%</option>
            <option value="18">18%</option>
          </select>
          <Button
            size="sm"
            disabled={isPending}
            onClick={() => run({ action: "gst", ids, value: Number(gst) as 0 | 5 | 18 })}
          >
            {t("apply")}
          </Button>
        </>
      ) : null}

      {confirmDeactivate ? (
        <>
          <span className="text-xs text-destructive">{t("bulkDeactivateConfirm", { count: selected.size })}</span>
          <Button size="sm" variant="destructive" disabled={isPending} onClick={() => run({ action: "deactivate", ids })}>
            {t("bulkDeactivate")}
          </Button>
        </>
      ) : null}

      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        disabled={isPending}
        onClick={() => {
          if (mode || confirmDeactivate) {
            setMode(null);
            setConfirmDeactivate(false);
          } else {
            clear();
          }
        }}
      >
        {mode || confirmDeactivate ? t("back") : t("clearSelection")}
      </Button>
    </div>
  );
}
