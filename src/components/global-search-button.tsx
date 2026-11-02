"use client";

import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { OPEN_GLOBAL_SEARCH_EVENT } from "@/components/global-search";

function openSearch() {
  window.dispatchEvent(new Event(OPEN_GLOBAL_SEARCH_EVENT));
}

/** Header trigger for <GlobalSearch />: an icon button below lg (the header is crowded there), a "Search... Ctrl K" pill from lg up. */
export function GlobalSearchButton() {
  const t = useTranslations("GlobalSearch");
  return (
    <>
      <button
        type="button"
        onClick={openSearch}
        aria-label={t("title")}
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted hover:text-foreground md:hidden transition-colors cursor-pointer"
      >
        <Search className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={openSearch}
        aria-label={t("title")}
        className="hidden h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-border/80 bg-muted/30 px-2.5 text-xs text-muted-foreground hover:bg-muted hover:border-border hover:text-foreground md:inline-flex transition-all cursor-pointer shadow-2xs"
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
