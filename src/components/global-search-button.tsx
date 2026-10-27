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
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
      >
        <Search className="h-5 w-5" aria-hidden />
      </button>
      <button
        type="button"
        onClick={openSearch}
        aria-label={t("title")}
        className="hidden h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-border bg-card px-3 text-sm text-muted-foreground hover:bg-muted lg:inline-flex"
      >
        <Search className="h-4 w-4" aria-hidden />
        <span>{t("buttonLabel")}</span>
        <kbd className="rounded border border-border px-1.5 py-0.5 text-[0.6875rem]">Ctrl K</kbd>
      </button>
    </>
  );
}
