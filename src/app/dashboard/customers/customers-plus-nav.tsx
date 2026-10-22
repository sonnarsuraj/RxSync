"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const PAGES = [
  { href: "/dashboard/customers", key: "navCustomers", exact: true },
  { href: "/dashboard/customers/promises", key: "navPromises", exact: false },
  { href: "/dashboard/customers/birthdays", key: "navBirthdays", exact: false },
  { href: "/dashboard/customers/feedback", key: "navFeedback", exact: false },
  { href: "/dashboard/customers/health-services", key: "navHealthServices", exact: false },
] as const;

/** Scrollable chip strip shared by the customers page and its extra tools (promises, birthdays, feedback, health services). */
export function CustomersPlusNav() {
  const t = useTranslations("CustomersPlus");
  const pathname = usePathname();
  return (
    <nav aria-label={t("navLabel")} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {PAGES.map((p) => {
        const active = p.exact ? pathname === p.href : pathname.startsWith(p.href);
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
