"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  LayoutDashboard,
  Package,
  Receipt,
  ShoppingCart,
  Truck,
  Users,
  BarChart3,
  Menu,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";

const links = [
  { href: "/dashboard", key: "dashboard" as const, icon: LayoutDashboard },
  { href: "/dashboard/inventory", key: "inventory" as const, icon: Package },
  { href: "/dashboard/billing", key: "billing" as const, icon: Receipt },
  { href: "/dashboard/purchases", key: "purchases" as const, icon: ShoppingCart },
  { href: "/dashboard/suppliers", key: "suppliers" as const, icon: Truck },
  { href: "/dashboard/customers", key: "customers" as const, icon: Users },
  { href: "/dashboard/reports", key: "reports" as const, icon: BarChart3 },
];

function isLinkActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
}

export function DashboardNav() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="sm:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button variant="outline" size="lg" className="shell-panel w-full justify-between px-4" />
            }
          >
            <span className="flex items-center gap-2">
              <Menu className="h-4 w-4" />
              {t("browseWorkAreas")}
            </span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </SheetTrigger>
          <SheetContent side="left" className="w-[88vw] max-w-sm border-0 bg-transparent p-3 shadow-none">
            <div className="shell-panel-strong h-full px-3 py-3">
              <div className="mb-3 px-2">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-primary/85">
                  {t("mobileEyebrow")}
                </p>
                <h2 className="mt-2 font-heading text-xl font-semibold tracking-[-0.04em] text-foreground">
                  {t("mobileTitle")}
                </h2>
              </div>
              <nav className="flex flex-col gap-2">
                {links.map((link) => {
                  const isActive = isLinkActive(pathname, link.href);
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center justify-between rounded-2xl px-3 py-3 text-sm font-medium transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground shadow-[0_18px_35px_-24px_color-mix(in_oklch,var(--primary)_75%,transparent)]"
                          : "bg-white/70 text-muted-foreground hover:bg-white hover:text-foreground",
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {t(link.key)}
                      </span>
                      <ChevronRight className="h-4 w-4 opacity-65" />
                    </Link>
                  );
                })}
              </nav>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      <nav className="shell-panel hidden gap-2 overflow-x-auto p-2 sm:flex">
        {links.map((link) => {
          const isActive = isLinkActive(pathname, link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium transition-all",
                isActive
                  ? "bg-primary text-primary-foreground shadow-[0_18px_35px_-24px_color-mix(in_oklch,var(--primary)_75%,transparent)]"
                  : "text-muted-foreground hover:bg-white hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {t(link.key)}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
