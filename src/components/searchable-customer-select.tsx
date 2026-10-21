"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type CustomerOption = { id: number | string; name: string; phone: string | null };

// A store that imported its whole register can have thousands of customers. Only the best matches are drawn
// (typing narrows them), so opening the list stays instant even on a cheap phone.
const MAX_SHOWN = 40;

/**
 * Searchable customer picker for billing. Matches the name or the phone number, ranks names that START with what was
 * typed first, and supports the keyboard (arrows + Enter). Replaces a plain Select that rendered every customer as a
 * DOM node, which had no search and got slow with a large list.
 */
export function SearchableCustomerSelect({
  customers,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder,
  noResultsText,
  keepTypingText,
  addNewLabel,
  onAddNew,
  id,
}: {
  customers: CustomerOption[];
  /** Selected customer id as a string, "" for walk-in. */
  value: string;
  onValueChange: (value: string) => void;
  /** Shown (and offered as the way to clear the choice) when nobody is selected: "Walk-in customer". */
  placeholder: string;
  searchPlaceholder: string;
  noResultsText: string;
  /** "Showing the first {n}. Keep typing to narrow it down." */
  keepTypingText: (shown: number, total: number) => string;
  addNewLabel: React.ReactNode;
  onAddNew: () => void;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = customers.find((c) => String(c.id) === value);
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");

  const { shown, total } = useMemo(() => {
    if (!q) return { shown: customers.slice(0, MAX_SHOWN), total: customers.length };
    const starts: CustomerOption[] = [];
    const contains: CustomerOption[] = [];
    for (const c of customers) {
      const name = c.name.toLowerCase();
      const phoneHit = qDigits.length >= 3 && !!c.phone && c.phone.includes(qDigits);
      if (name.startsWith(q) || (phoneHit && c.phone!.startsWith(qDigits))) starts.push(c);
      else if (name.includes(q) || phoneHit) contains.push(c);
    }
    const all = starts.concat(contains);
    return { shown: all.slice(0, MAX_SHOWN), total: all.length };
  }, [customers, q, qDigits]);

  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [open]);

  // Keep the keyboard-highlighted row in view.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery("");
      setActive(0);
    }
  }

  function choose(next: string) {
    onValueChange(next);
    setOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, shown.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const pick = shown[active] ?? shown[0];
      if (pick) choose(String(pick.id));
    }
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        id={id}
        className="flex h-11 w-full items-center justify-between gap-1.5 rounded-xl border border-input bg-muted/60 py-2 pr-3 pl-3 text-left text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <span className={cn("flex-1 truncate", !selected && "text-muted-foreground")}>
          {selected ? `${selected.name}${selected.phone ? ` (${selected.phone})` : ""}` : placeholder}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex max-h-[min(var(--available-height),24rem)] w-(--anchor-width) flex-col overflow-hidden p-0"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-2">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            autoComplete="off"
            className="h-7 border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onAddNew();
            }}
            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-primary hover:bg-accent"
          >
            {addNewLabel}
          </button>
          {value !== "" ? (
            <button
              type="button"
              onClick={() => choose("")}
              className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground hover:bg-accent"
            >
              {placeholder}
            </button>
          ) : null}
          {shown.length > 0 ? (
            shown.map((customer, index) => (
              <button
                key={customer.id}
                type="button"
                data-index={index}
                onClick={() => choose(String(customer.id))}
                onMouseEnter={() => setActive(index)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-accent",
                  index === active && "bg-accent",
                  String(customer.id) === value && "font-medium",
                )}
              >
                <span className="truncate">{customer.name}</span>
                {customer.phone ? <span className="shrink-0 text-xs text-muted-foreground">{customer.phone}</span> : null}
              </button>
            ))
          ) : (
            <p className="px-2.5 py-4 text-center text-sm text-muted-foreground">{noResultsText}</p>
          )}
          {total > shown.length ? (
            <p className="px-2.5 py-2 text-center text-xs text-muted-foreground">{keepTypingText(shown.length, total)}</p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
