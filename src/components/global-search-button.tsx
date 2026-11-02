"use client";

import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { OPEN_GLOBAL_SEARCH_EVENT } from "@/components/global-search";

function openSearch() {
  window.dispatchEvent(new Event(OPEN_GLOBAL_SEARCH_EVENT));
}

/** Header trigger for <GlobalSearch />: a 36px icon button until xl (the header is crowded below that), then the "Search... Ctrl K" pill. */
export function GlobalSearchButton() {
  const t = useTranslations("GlobalSearch");
  return (
    <>
      <button
        type="button"
        onClick={openSearch}
        aria-label={t("title")}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground xl:hidden transition-colors cursor-pointer"
      >
        <Search className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={openSearch}
        aria-label={t("title")}
        className="hidden h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-border/70 bg-transparent px-3 text-xs text-muted-foreground hover:bg-muted hover:text-foreground xl:inline-flex transition-colors cursor-pointer"
      >
        <Search className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="font-normal">{t("buttonLabel")}</span>
        <kbd className="rounded border border-border bg-background px-1.5 py-0.5 text-[0.625rem] font-medium font-mono text-muted-foreground">
          Ctrl K
        </kbd>
      </button>
    </>
  );
}
