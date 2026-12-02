"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getStoreCompanyNames, mergeCompanyNames } from "@/lib/actions/companies";
import { invalidateStoreCompaniesCache } from "@/components/company-input";
import { findDuplicateGroups, type CompanyGroup } from "@/lib/company-names";
import { cn } from "@/lib/utils";

/**
 * "Tidy company names": the store's company names that are probably one company, each group mergeable into one
 * spelling with a tap (the company-wise report then shows them together). Groups that differ only in case / dots /
 * "Pvt Ltd" are marked as the same company; likely typos are marked "check first". The owner picks which spelling
 * to keep (the most used is preselected). Only the medicines' company text changes.
 */
export function TidyCompaniesDialog({ trigger }: { trigger: React.ReactElement }) {
  const t = useTranslations("Inventory");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<CompanyGroup[] | null>(null);
  const [targets, setTargets] = useState<Record<number, string>>({});
  const [busyGroup, setBusyGroup] = useState<number | null>(null);
  const [, startTransition] = useTransition();
  const [changed, setChanged] = useState(false);

  async function load() {
    const list = await getStoreCompanyNames();
    const found = findDuplicateGroups(list);
    setGroups(found);
    setTargets(Object.fromEntries(found.map((g, i) => [i, g.target])));
  }

  async function merge(index: number) {
    const group = groups?.[index];
    if (!group) return;
    const to = targets[index] ?? group.target;
    setBusyGroup(index);
    const res = await mergeCompanyNames({ from: group.names.map((n) => n.name).filter((n) => n !== to), to });
    setBusyGroup(null);
    if (res.error) {
      toast.error(t("tidyFailed"));
      return;
    }
    invalidateStoreCompaniesCache();
    toast.success(t("tidyMerged", { count: res.updated ?? 0, name: to }));
    setChanged(true);
    await load();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setGroups(null);
          void load();
        } else if (changed) {
          setChanged(false);
          startTransition(() => router.refresh());
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="flex max-h-[88dvh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="shrink-0 border-b border-border p-5 pr-12">
          <DialogTitle>{t("tidyTitle")}</DialogTitle>
          <DialogDescription>{t("tidyIntro")}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5">
          {groups === null ? (
            <div className="flex justify-center py-8" aria-live="polite">
              <span className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden />
            </div>
          ) : groups.length === 0 ? (
            <p className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-6 text-center text-sm font-medium text-primary">{t("tidyAllClean")}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {groups.map((g, i) => {
                const to = targets[i] ?? g.target;
                const total = g.names.reduce((s, n) => s + n.count, 0);
                return (
                  <li key={g.names.map((n) => n.name).join("|")} className="rounded-xl border border-border p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold",
                          g.certain ? "bg-primary/10 text-primary" : "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
                        )}
                      >
                        {g.certain ? t("tidySame") : t("tidyLikely")}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">{t("companyMedicines", { count: total })}</span>
                    </div>
                    <fieldset className="flex flex-col gap-1.5">
                      <legend className="mb-1 text-xs text-muted-foreground">{t("tidyKeep")}</legend>
                      {g.names.map((n) => (
                        <label
                          key={n.name}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                        >
                          <input
                            type="radio"
                            name={`tidy-${i}`}
                            checked={to === n.name}
                            onChange={() => setTargets((prev) => ({ ...prev, [i]: n.name }))}
                            className="accent-[var(--primary)]"
                          />
                          <span className="min-w-0 flex-1 truncate font-medium">{n.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{n.count}</span>
                        </label>
                      ))}
                    </fieldset>
                    <Button
                      type="button"
                      size="sm"
                      className="mt-3 w-full sm:w-auto"
                      disabled={busyGroup !== null}
                      loading={busyGroup === i}
                      onClick={() => void merge(i)}
                    >
                      {t("tidyMergeInto", { name: to })}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
