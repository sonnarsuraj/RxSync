"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard", key: "dashboard" as const },
  { href: "/dashboard/inventory", key: "inventory" as const },
  { href: "/dashboard/billing", key: "billing" as const },
  { href: "/dashboard/purchases", key: "purchases" as const },
  { href: "/dashboard/suppliers", key: "suppliers" as const },
  { href: "/dashboard/customers", key: "customers" as const },
  { href: "/dashboard/reports", key: "reports" as const },
];

export function DashboardNav() {
  const t = useTranslations("Nav");
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto border-b px-4 py-2 sm:px-6">
      {links.map((link) => {
        const isActive =
          link.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(link.href);

        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t(link.key)}
          </Link>
        );
      })}
    </nav>
  );
}
