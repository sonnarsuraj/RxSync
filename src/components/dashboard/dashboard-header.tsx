"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { OPEN_MENU_EVENT } from "@/components/dashboard-nav";

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : (parts[0][1] ?? "");
  return (first + last).toUpperCase();
}

/**
 * Two quiet lines: a greeting and the store. On a phone the pill on the right opens the same categorised menu as the
 * bottom bar's "More"; on a bigger screen the sidebar is always there, so the pill is not shown.
 */
export function DashboardHeader({ greeting, userName, storeName }: { greeting: string; userName: string; storeName: string }) {
  const t = useTranslations("DashboardHome");
  return (
    <div data-dashboard-home className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate font-heading text-xl font-medium tracking-tight">
          {greeting}
          {userName ? `, ${userName}` : ""}
        </h1>
        {storeName ? <p className="truncate text-xs text-muted-foreground">{storeName}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
        aria-label={t("menu")}
        data-menu-pill
        className="flex h-9 shrink-0 items-center gap-2 rounded-full border border-border bg-card px-2.5 transition-colors hover:bg-muted active:scale-95 sm:hidden"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[0.625rem] font-semibold text-primary-foreground">
          {initialsOf(userName)}
        </span>
        <Menu className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
      </button>
    </div>
  );
}
