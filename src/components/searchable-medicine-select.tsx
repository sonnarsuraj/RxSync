"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type MedicineOption = { id: number | string; name: string };

/**
 * A searchable dropdown for picking a medicine from a large, already-loaded
 * list — plain Select has no way to type-filter and, on a small phone
 * screen, a list of hundreds of items with no search is unusable (reported
 * directly by a store owner). Height-capped and scrollable rather than
 * growing past the viewport.
 */
export function SearchableMedicineSelect({
  medicines,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder,
  noResultsText,
  id,
  extraOption,
}: {
  medicines: MedicineOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  searchPlaceholder: string;
  noResultsText: string;
  id?: string;
  extraOption?: { value: string; label: React.ReactNode };
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = medicines.find((m) => String(m.id) === value);
  const normalizedQuery = query.trim().toLowerCase();
  // Memoized (not gated on `open`) so a purchase with many line items doesn't
  // re-filter every closed dropdown's full medicine list on every keystroke
  // elsewhere in the form — React skips recompute when neither the catalog
  // nor this dropdown's own query changed. Deliberately NOT forced to `[]`
  // while closed: that would flash "No medicines found" during the popup's
  // own closing animation, right after a real selection.
  const filtered = useMemo(() => {
    return normalizedQuery
      ? medicines.filter((m) => m.name.toLowerCase().includes(normalizedQuery))
      : medicines;
  }, [medicines, normalizedQuery]);

  useEffect(() => {
    if (open) {
      // Popover content mounts async; a tick later the input actually exists.
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [open]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) setQuery("");
  }

  function handleSelect(next: string) {
    onValueChange(next);
    setOpen(false);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (filtered.length > 0) handleSelect(String(filtered[0].id));
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        id={id}
        className="flex h-10 w-full items-center justify-between gap-1.5 rounded-xl border border-input bg-muted/60 py-2 pr-3 pl-3 text-left text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <span className={cn("flex-1 truncate", !selected && "text-muted-foreground")}>
          {selected ? selected.name : placeholder}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex max-h-[min(var(--available-height),22rem)] w-(--anchor-width) flex-col overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-2">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            autoComplete="off"
            className="h-7 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1">
          {extraOption ? (
            <button
              type="button"
              onClick={() => handleSelect(extraOption.value)}
              className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-primary hover:bg-accent"
            >
              {extraOption.label}
            </button>
          ) : null}
          {filtered.length > 0 ? (
            filtered.map((medicine) => (
              <button
                key={medicine.id}
                type="button"
                onClick={() => handleSelect(String(medicine.id))}
                className={cn(
                  "flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm hover:bg-accent",
                  String(medicine.id) === value && "bg-accent/60 font-medium",
                )}
              >
                {medicine.name}
              </button>
            ))
          ) : (
            <p className="px-2.5 py-4 text-center text-sm text-muted-foreground">{noResultsText}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
