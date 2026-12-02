"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Building2, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getStoreCompanyNames } from "@/lib/actions/companies";
import { suggestCompanies, type CompanyCount } from "@/lib/company-names";
import { cn } from "@/lib/utils";

// The store's company list, shared by every open form and refreshed at most once a minute. Saves that change it (add /
// edit medicine, merge spellings) call invalidateStoreCompaniesCache() so the next open shows the new names; a failed
// load is not cached (the next open retries instead of suggesting nothing for a minute).
let cache: { at: number; list: Promise<CompanyCount[]> } | null = null;
function storeCompanies(): Promise<CompanyCount[]> {
  if (!cache || Date.now() - cache.at > 60_000) {
    const entry: { at: number; list: Promise<CompanyCount[]> } = {
      at: Date.now(),
      list: getStoreCompanyNames().catch(() => {
        if (cache === entry) cache = null;
        return [];
      }),
    };
    cache = entry;
  }
  return cache.list;
}

/** Drops the cached company list so the next company field to open reloads it (call after a save that changes it). */
export function invalidateStoreCompaniesCache() {
  cache = null;
}

/**
 * Company / brand field that steers toward names the store already uses, so one company isn't saved under several
 * spellings (which splits the company-wise report): a dropdown of existing names (most used first), "will be saved
 * as X" when only case / dots / spacing / "Pvt Ltd" differ (the server reuses X), and "did you mean X?" for a likely
 * typo (never changed without a tap). Still free text: a genuinely new company is typed and saved as is.
 */
export function CompanyInput({
  id,
  name,
  value,
  onChange,
  placeholder,
  className,
}: {
  id: string;
  name: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const t = useTranslations("Inventory");
  const listId = useId();
  const [companies, setCompanies] = useState<CompanyCount[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void storeCompanies().then((list) => alive && setCompanies(list));
    return () => {
      alive = false;
    };
  }, []);

  const s = useMemo(() => suggestCompanies(value, companies), [value, companies]);
  // Nothing to offer when the box already holds exactly the one match.
  const options = s.matches.length === 1 && s.matches[0].name === value.trim() ? [] : s.matches;
  const showList = open && options.length > 0;

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div ref={wrapRef} className="relative flex flex-col gap-1.5">
      <Input
        id={id}
        name={name}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % options.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault(); // pick the highlighted name, don't submit the form
            pick(options[active].name);
          } else if (e.key === "Escape") {
            e.stopPropagation(); // close the list, not the dialog
            setOpen(false);
          }
        }}
        className={className}
      />

      {showList ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(2.5rem+0.25rem)] z-50 max-h-56 overflow-y-auto rounded-lg border border-border bg-popover py-1 shadow-lg"
        >
          {options.map((c, i) => (
            <li key={c.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()} // keep focus in the input so blur doesn't close first
                onClick={() => pick(c.name)}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                  i === active && "bg-muted",
                )}
              >
                <Building2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="shrink-0 text-[0.6875rem] text-muted-foreground tabular-nums">{t("companyMedicines", { count: c.count })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {s.savedAs ? (
        <p className="text-[0.6875rem] text-primary">{t("companySavedAs", { name: s.savedAs })}</p>
      ) : s.didYouMean.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.6875rem] text-amber-800 dark:text-amber-300">
          <Sparkles className="size-3 shrink-0" aria-hidden />
          {t("companyDidYouMean")}
          {s.didYouMean.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => pick(c.name)}
              className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-200"
            >
              {c.name}
            </button>
          ))}
        </p>
      ) : null}
    </div>
  );
}
