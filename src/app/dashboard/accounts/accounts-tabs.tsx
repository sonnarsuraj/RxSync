"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const ACCOUNTS_PAGES = [
  { href: "/dashboard/accounts/cash-book", key: "cashBook" },
  { href: "/dashboard/accounts/cheques", key: "cheques" },
  { href: "/dashboard/accounts/gst-export", key: "gstExport" },
  { href: "/dashboard/accounts/payables", key: "payables" },
] as const;

/** Scrollable chip strip shared by every Accounts page (hidden on paper). */
export function AccountsTabs() {
  const t = useTranslations("Accounts");
  const pathname = usePathname();
  const onLanding = pathname === "/dashboard/accounts";
  const base = "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium sm:h-8 sm:text-xs";
  return (
    <nav aria-label={t("title")} className="rx-no-print -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 print:hidden">
      <Link href="/dashboard/accounts" className={cn(base, onLanding ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>
        {t("overview")}
      </Link>
      {ACCOUNTS_PAGES.map((p) => {
        const active = pathname.startsWith(p.href);
        return (
          <Link key={p.href} href={p.href} aria-current={active ? "page" : undefined} className={cn(base, active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>
            {t(p.key)}
          </Link>
        );
      })}
    </nav>
  );
}
