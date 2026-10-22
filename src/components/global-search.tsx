"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { globalSearch } from "@/lib/actions/global-search";
import {
  flattenGroups,
  GROUP_ORDER,
  isSearchable,
  moveIndex,
  normalizeQuery,
  type SearchGroup,
  type SearchResult,
} from "@/lib/global-search";

export const OPEN_GLOBAL_SEARCH_EVENT = "rxsync:open-search";

const EMPTY: Record<SearchGroup, SearchResult[]> = { medicines: [], customers: [], suppliers: [], bills: [] };

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * Command palette: mount once in the dashboard layout/header. Opens with Ctrl/Cmd+K or "/" (outside text fields), or
 * when <GlobalSearchButton /> dispatches OPEN_GLOBAL_SEARCH_EVENT.
 */
export function GlobalSearch() {
  const t = useTranslations("GlobalSearch");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(-1);
  const requestId = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    requestId.current += 1;
    setQuery("");
    setGroups(EMPTY);
    setLoading(false);
    setFailed(false);
    setActive(-1);
  }, []);

  const onOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!next) reset();
    },
    [reset],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      } else if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isTypingTarget(e.target) &&
        // Billing uses "/" to focus its own medicine search; Ctrl/Cmd+K still opens this one there.
        !window.location.pathname.startsWith("/dashboard/billing")
      ) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_GLOBAL_SEARCH_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_GLOBAL_SEARCH_EVENT, onOpenEvent);
    };
  }, []);

  // Debounced search; a counter drops answers that arrive after a newer keystroke.
  useEffect(() => {
    if (!open) return;
    if (!isSearchable(query)) {
      requestId.current += 1;
      return;
    }
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await globalSearch({ query: normalizeQuery(query) });
        if (id !== requestId.current) return;
        if (res.success) {
          setGroups(res.groups);
          setFailed(false);
          setActive(flattenGroups(res.groups).length > 0 ? 0 : -1);
        } else {
          setFailed(true);
        }
      } catch {
        if (id === requestId.current) setFailed(true);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, open]);

  const searchable = isSearchable(query);
  const flat = searchable ? flattenGroups(groups) : [];

  useEffect(() => {
    if (active < 0) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function go(result: SearchResult) {
    setOpen(false);
    reset();
    router.push(result.href);
  }

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((cur) => moveIndex(cur, e.key === "ArrowDown" ? 1 : -1, flat.length));
    } else if (e.key === "Enter") {
      const target = flat[active];
      if (target) {
        e.preventDefault();
        go(target);
      }
    }
  }

  let index = -1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="top-[12%] max-w-xl translate-y-0 gap-0 p-0 sm:top-[15%]">
        <DialogTitle className="sr-only">{t("title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("hint")}</DialogDescription>
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={t("placeholder")}
            aria-label={t("title")}
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls="global-search-list"
            aria-activedescendant={active >= 0 ? `global-search-opt-${active}` : undefined}
            autoComplete="off"
            inputMode="search"
            enterKeyHint="search"
            spellCheck={false}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
          />
          {loading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-hidden /> : null}
          <kbd className="hidden shrink-0 rounded border border-border px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground sm:inline">Esc</kbd>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("close")}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted active:scale-95 sm:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div ref={listRef} id="global-search-list" role="listbox" className="max-h-[60dvh] overflow-y-auto p-1.5">
          {!searchable ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t("hint")}</p>
          ) : failed ? (
            <p className="px-3 py-8 text-center text-sm text-destructive">{t("error")}</p>
          ) : flat.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{loading ? t("searching") : t("noResults")}</p>
          ) : (
            GROUP_ORDER.map((g) =>
              groups[g].length === 0 ? null : (
                <div key={g} role="group" aria-label={t(`groups.${g}`)} className="pb-1">
                  <p className="px-2.5 pb-1 pt-2 text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">{t(`groups.${g}`)}</p>
                  {groups[g].map((r) => {
                    index += 1;
                    const i = index;
                    return (
                      <button
                        key={`${g}-${r.id}`}
                        type="button"
                        role="option"
                        id={`global-search-opt-${i}`}
                        data-index={i}
                        aria-selected={i === active}
                        onMouseMove={() => setActive(i)}
                        onClick={() => go(r)}
                        className={
                          "flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm " +
                          (i === active ? "bg-accent text-accent-foreground" : "hover:bg-muted")
                        }
                      >
                        <span className="min-w-0 truncate font-medium">{r.title}</span>
                        {r.subtitle ? <span className="shrink-0 truncate text-xs text-muted-foreground">{r.subtitle}</span> : null}
                      </button>
                    );
                  })}
                </div>
              ),
            )
          )}
        </div>
        <div className="hidden items-center gap-4 border-t border-border px-3 py-2 text-[0.6875rem] text-muted-foreground sm:flex">
          <span>{t("footerNavigate")}</span>
          <span>{t("footerOpen")}</span>
          <span>{t("footerClose")}</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
