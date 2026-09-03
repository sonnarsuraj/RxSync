"use client";

import { useMemo, useState } from "react";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatOptionalText } from "@/lib/utils";

export type PartyOption = { id: number; name: string; phone: string | null; balance: number };

// Shared by the customer and supplier quick-payment dialogs' search step —
// pure filter/render with no money-math to risk diverging between the two,
// unlike PaymentFormFields (which stays parallel, not shared, per this
// codebase's convention). Filters a preloaded array in-memory, same
// "fetch once, filter client-side" pattern as searchable-medicine-select.tsx
// (a single store's customer/supplier count is realistically small enough
// that server-side debounced search isn't needed).
export function PartySearchList({
  parties,
  onSelect,
  searchPlaceholder,
  noResultsText,
  loadingText,
  loading,
}: {
  parties: PartyOption[];
  onSelect: (party: PartyOption) => void;
  searchPlaceholder: string;
  noResultsText: string;
  loadingText: string;
  loading: boolean;
}) {
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!normalizedQuery) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(normalizedQuery) ||
        (p.phone ?? "").toLowerCase().includes(normalizedQuery),
    );
  }, [parties, normalizedQuery]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightedIndex(0);
          }}
          onKeyDown={(e) => {
            if (filtered.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlightedIndex((i) => Math.min(i + 1, filtered.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlightedIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const selected = filtered[highlightedIndex];
              if (selected) onSelect(selected);
            }
          }}
          placeholder={searchPlaceholder}
          className="pl-9"
          autoFocus
        />
      </div>
      <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
        {loading ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">{loadingText}</p>
        ) : filtered.length > 0 ? (
          filtered.map((party, idx) => {
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={party.id}
                type="button"
                onClick={() => onSelect(party)}
                onMouseEnter={() => setHighlightedIndex(idx)}
                className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                  isHighlighted ? "bg-accent text-accent-foreground font-medium" : "hover:bg-accent"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{party.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{formatOptionalText(party.phone)}</p>
                </div>
                {party.balance > 0 ? (
                  <Badge variant="warning" className="shrink-0">
                    {formatCurrency(party.balance)}
                  </Badge>
                ) : party.balance < 0 ? (
                  <Badge variant="success" className="shrink-0">
                    Adv: {formatCurrency(Math.abs(party.balance))}
                  </Badge>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">{formatCurrency(0)}</span>
                )}
              </button>
            );
          })
        ) : (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">{noResultsText}</p>
        )}
      </div>
    </div>
  );
}
