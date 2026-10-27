"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addOpeningStock } from "@/lib/actions/opening-stock";
import { todayIST } from "@/lib/cash-book";
import { cleanOpeningRow, type RowProblem } from "@/lib/opening-stock";
import { cn } from "@/lib/utils";

export type UnstockedMedicine = { id: number; name: string; company: string | null; unit: string; price: number };

type Draft = { qty?: string; mrp?: string; cost?: string; expiry?: string };
type Drafts = Record<number, Draft>;

const PAGE = 60;
const fieldClass = "h-10 w-full";
// Toasts go to the top here: the default bottom-right spot is exactly where the pinned save bar's button is.
const TOAST = { position: "top-center" } as const;
const labelClass = "mb-1 block text-[0.6875rem] font-medium text-muted-foreground";

/**
 * One sheet to give the medicines you already added their first stock: type how many, confirm the MRP, set an expiry
 * month (or one for all). Rows left empty are skipped. What you typed is kept on this device until it is saved, so a
 * refresh or a dropped connection does not lose a long list.
 */
export function OpeningStockClient({
  medicines,
  totalUnstocked,
  canSetCost,
  storeId,
}: {
  medicines: UnstockedMedicine[];
  totalUnstocked: number;
  canSetCost: boolean;
  storeId: number;
}) {
  const t = useTranslations("OpeningStock");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const draftKey = `rxsync_opening_stock_${storeId}`;
  const [drafts, setDrafts] = useState<Drafts>({});
  const [defaultExpiry, setDefaultExpiry] = useState("");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE);
  const [problems, setProblems] = useState<Record<number, RowProblem | "saveFailed">>({});
  const [hydrated, setHydrated] = useState(false);
  const restored = useRef(false);

  // Restore what was typed before (browser storage can be missing or blocked: then it just starts empty).
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw) as { drafts?: Drafts; defaultExpiry?: string };
        const known = new Set(medicines.map((m) => m.id));
        const kept: Drafts = {};
        for (const [id, d] of Object.entries(saved.drafts ?? {})) if (known.has(Number(id))) kept[Number(id)] = d;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore after mount; localStorage does not exist while the server renders
        setDrafts(kept);
        setDefaultExpiry(typeof saved.defaultExpiry === "string" ? saved.defaultExpiry : "");
      }
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, [draftKey, medicines]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ drafts, defaultExpiry }));
    } catch {
      /* ignore */
    }
  }, [drafts, defaultExpiry, draftKey, hydrated]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? medicines.filter((m) => m.name.toLowerCase().includes(q) || (m.company ?? "").toLowerCase().includes(q)) : medicines;
  }, [medicines, query]);

  const filledCount = medicines.filter((m) => Number(drafts[m.id]?.qty) > 0).length;
  const set = (id: number, patch: Draft) => {
    setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
    setProblems((p) => {
      if (!(id in p)) return p;
      const next = { ...p };
      delete next[id];
      return next;
    });
  };

  const save = () => {
    const today = todayIST();
    const rows = medicines
      .filter((m) => Number(drafts[m.id]?.qty) > 0)
      .map((m) => {
        const d = drafts[m.id] ?? {};
        return {
          medicineId: m.id,
          quantity: Number(d.qty),
          mrp: d.mrp !== undefined && d.mrp !== "" ? Number(d.mrp) : m.price,
          cost: canSetCost && d.cost ? Number(d.cost) : undefined,
          expiry: d.expiry || undefined,
        };
      });
    if (rows.length === 0) {
      toast.error(t("nothingToSave"), TOAST);
      return;
    }
    const found: Record<number, RowProblem> = {};
    for (const r of rows) {
      const checked = cleanOpeningRow(r, defaultExpiry || undefined, today, canSetCost);
      if (!checked.ok) found[r.medicineId] = checked.problem;
    }
    if (Object.keys(found).length > 0) {
      setProblems(found);
      toast.error(t("fixRows", { count: Object.keys(found).length }), TOAST);
      return;
    }
    startTransition(async () => {
      const res = await addOpeningStock({ rows, defaultExpiry: defaultExpiry || undefined });
      if (res.error) {
        toast.error(t(res.error === "forbidden" ? "notAllowed" : "saveFailed"), TOAST);
        return;
      }
      const failed: Record<number, RowProblem | "saveFailed"> = {};
      for (const p of res.problems) failed[p.medicineId] = p.problem;
      setProblems(failed);
      // Forget what was saved (and anything the server said was already stocked); keep only rows still needing attention.
      setDrafts((d) => {
        const next: Drafts = {};
        for (const [id, v] of Object.entries(d)) if (Number(id) in failed) next[Number(id)] = v;
        return next;
      });
      if (res.added > 0) toast.success(t("added", { count: res.added }), TOAST);
      if (res.alreadyStocked > 0) toast.info(t("alreadyStocked", { count: res.alreadyStocked }), TOAST);
      if (res.problems.length > 0) toast.error(t("fixRows", { count: res.problems.length }), TOAST);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
        <div>
          <label htmlFor="os-search" className={labelClass}>
            {t("searchLabel")}
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="os-search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisible(PAGE);
              }}
              placeholder={t("searchPlaceholder")}
              className="h-10 pl-9"
              autoComplete="off"
            />
          </div>
        </div>
        <div>
          <label htmlFor="os-expiry-all" className={labelClass}>
            {t("expiryAll")}
          </label>
          <Input id="os-expiry-all" type="month" value={defaultExpiry} onChange={(e) => setDefaultExpiry(e.target.value)} placeholder="MM/YYYY" className="h-10" />
          <p className="mt-1 text-[0.6875rem] text-muted-foreground">{t("expiryAllHint")}</p>
        </div>
      </div>

      {totalUnstocked > medicines.length ? (
        <p className="text-xs text-muted-foreground">{t("moreHidden", { shown: medicines.length, total: totalUnstocked })}</p>
      ) : null}

      <ul className="flex flex-col gap-2.5">
        {filtered.slice(0, visible).map((m) => {
          const d = drafts[m.id] ?? {};
          const problem = problems[m.id];
          return (
            <li key={m.id} className={cn("rounded-xl border bg-card p-3", problem ? "border-destructive/50" : "border-border", Number(d.qty) > 0 && !problem && "border-primary/40")}>
              <div className="mb-2 min-w-0">
                <p className="truncate text-sm font-semibold">{m.name}</p>
                {m.company ? <p className="truncate text-xs text-muted-foreground">{m.company}</p> : null}
              </div>
              <div className={cn("grid grid-cols-2 gap-2", canSetCost ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
                <div>
                  <label htmlFor={`os-q-${m.id}`} className={labelClass}>
                    {t("qty", { unit: m.unit })}
                  </label>
                  <Input id={`os-q-${m.id}`} inputMode="numeric" value={d.qty ?? ""} onChange={(e) => set(m.id, { qty: e.target.value.replace(/\D/g, "").slice(0, 7) })} className={fieldClass} />
                </div>
                <div>
                  <label htmlFor={`os-m-${m.id}`} className={labelClass}>
                    {t("mrp")}
                  </label>
                  <Input id={`os-m-${m.id}`} inputMode="decimal" value={d.mrp ?? (m.price > 0 ? String(m.price) : "")} onChange={(e) => set(m.id, { mrp: e.target.value.replace(/[^\d.]/g, "").slice(0, 10) })} className={fieldClass} />
                </div>
                {canSetCost ? (
                  <div>
                    <label htmlFor={`os-c-${m.id}`} className={labelClass}>
                      {t("cost")}
                    </label>
                    <Input id={`os-c-${m.id}`} inputMode="decimal" value={d.cost ?? ""} onChange={(e) => set(m.id, { cost: e.target.value.replace(/[^\d.]/g, "").slice(0, 10) })} className={fieldClass} />
                  </div>
                ) : null}
                <div>
                  <label htmlFor={`os-e-${m.id}`} className={labelClass}>
                    {t("expiry")}
                  </label>
                  <Input id={`os-e-${m.id}`} type="month" value={d.expiry ?? ""} onChange={(e) => set(m.id, { expiry: e.target.value })} placeholder={defaultExpiry ? t("sameAsAll") : "MM/YYYY"} className={fieldClass} />
                </div>
              </div>
              {problem ? <p className="mt-2 text-xs font-medium text-destructive">{t(`problem_${problem}`)}</p> : null}
            </li>
          );
        })}
      </ul>

      {filtered.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{t("noMatch")}</p> : null}
      {filtered.length > visible ? (
        <Button type="button" variant="outline" onClick={() => setVisible((v) => v + PAGE)} className="self-center">
          {t("showMore", { count: filtered.length - visible })}
        </Button>
      ) : null}
      {canSetCost ? <p className="text-xs text-muted-foreground">{t("costHint")}</p> : null}

      {/* Pinned to the screen (the page scrolls at window level, so "sticky" cannot hold it). On phones it sits above the
          tab bar; from sm up it leaves room for the sidebar on the left and the chat / scroll-to-top buttons on the right.
          The page's bottom padding keeps the last row clear of it. */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur sm:bottom-4 sm:left-64 sm:right-24 sm:rounded-xl sm:border">
        <p className="text-sm text-muted-foreground">{filledCount > 0 ? t("ready", { count: filledCount }) : t("fillHint")}</p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" render={<Link href="/dashboard/inventory" />} nativeButton={false}>
            {t("later")}
          </Button>
          <Button type="button" onClick={save} disabled={pending || filledCount === 0}>
            {pending ? t("saving") : t("save", { count: filledCount })}
          </Button>
        </div>
      </div>
      <div className="h-14" aria-hidden />
    </div>
  );
}
