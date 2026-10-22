"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const COMPLIANCE_PAGES = [
  { href: "/dashboard/compliance/schedule-register", key: "scheduleRegister" },
  { href: "/dashboard/compliance/narcotics", key: "narcotics" },
  { href: "/dashboard/compliance/pharmacist-log", key: "pharmacistLog" },
  { href: "/dashboard/compliance/licences", key: "licences" },
  { href: "/dashboard/compliance/fridge-log", key: "fridgeLog" },
  { href: "/dashboard/compliance/disposal", key: "disposal" },
] as const;

/** Scrollable chip strip shared by every Compliance page (hidden on paper). */
export function ComplianceTabs() {
  const t = useTranslations("Compliance");
  const pathname = usePathname();
  const onLanding = pathname === "/dashboard/compliance";
  return (
    <nav aria-label={t("title")} className="rx-no-print -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 print:hidden">
      <Link
        href="/dashboard/compliance"
        className={cn(
          "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium sm:h-8 sm:text-xs",
          onLanding ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted",
        )}
      >
        {t("overview")}
      </Link>
      {COMPLIANCE_PAGES.map((p) => {
        const active = pathname.startsWith(p.href);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium sm:h-8 sm:text-xs",
              active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted",
            )}
          >
            {t(p.key)}
          </Link>
        );
      })}
    </nav>
  );
}
