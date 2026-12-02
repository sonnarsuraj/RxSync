"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Pick any number of companies/brands for the Company-wise report (store owners asked for more than "all or one").
 * An empty selection means all companies. Searchable, because a store can carry dozens of brands, some with
 * look-alike names ("AYULAB" / "AYULAB.PVT.LTD").
 */
export function CompanyMultiSelect({
  companies,
  selected,
  onChange,
}: {
  companies: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const chosen = useMemo(() => new Set(selected), [selected]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? companies.filter((c) => c.toLowerCase().includes(q)) : companies;
  }, [companies, query]);

  const toggle = (name: string) =>
    onChange(chosen.has(name) ? selected.filter((c) => c !== name) : [...selected, name].sort((a, b) => a.localeCompare(b)));
  const label = selected.length === 0 ? "All companies" : selected.length === 1 ? selected[0] : `${selected.length} companies`;
  const allShownChosen = shown.length > 0 && shown.every((c) => chosen.has(c));

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            id="company-select-trigger"
            className="h-9 w-[12rem] shrink-0 justify-between gap-2 bg-background text-xs font-normal"
            aria-label={`Companies: ${label}`}
          />
        }
      >
        <span className="truncate">{label}</span>
        <span className="flex shrink-0 items-center gap-1">
          {selected.length > 1 ? (
            <span className="rounded-full bg-primary/10 px-1.5 text-[0.625rem] font-semibold text-primary tabular-nums">{selected.length}</span>
          ) : null}
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search companies…"
            aria-label="Search companies"
            className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            // Keyboard + mouse: type straight away. Touch (the counter tablet): no auto-focus, or the on-screen keyboard
            // pops up over the list the owner wants to tick.
            autoFocus={typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches}
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5 text-xs">
          <button
            type="button"
            className="font-medium text-primary disabled:text-muted-foreground"
            disabled={shown.length === 0}
            onClick={() =>
              onChange(
                allShownChosen
                  ? selected.filter((c) => !shown.includes(c))
                  : Array.from(new Set([...selected, ...shown])).sort((a, b) => a.localeCompare(b)),
              )
            }
          >
            {allShownChosen ? (query ? "Untick these" : "Untick all") : query ? `Tick these (${shown.length})` : "Tick all"}
          </button>
          {selected.length > 0 ? (
            <button type="button" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground" onClick={() => onChange([])}>
              <X className="size-3" aria-hidden /> Clear ({selected.length})
            </button>
          ) : (
            <span className="text-muted-foreground">Showing all</span>
          )}
        </div>

        <ul className="max-h-72 overflow-y-auto py-1" role="listbox" aria-multiselectable="true" aria-label="Companies">
          {shown.map((name) => {
            const on = chosen.has(name);
            return (
              <li key={name} role="option" aria-selected={on}>
                <button
                  type="button"
                  onClick={() => toggle(name)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                    on && "bg-primary/5 font-medium",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded border",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
                    )}
                    aria-hidden
                  >
                    {on ? <Check className="size-3" strokeWidth={3} /> : null}
                  </span>
                  <span className="min-w-0 truncate">{name}</span>
                </button>
              </li>
            );
          })}
          {shown.length === 0 ? <li className="px-3 py-4 text-center text-xs text-muted-foreground">No company matches</li> : null}
        </ul>

        <div className="border-t border-border p-2">
          <Button type="button" size="sm" className="w-full" onClick={() => setOpen(false)}>
            {selected.length === 0 ? "Show all companies" : `Show ${selected.length === 1 ? selected[0] : `${selected.length} companies`}`}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
