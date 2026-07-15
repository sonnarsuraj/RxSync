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
  MoreHorizontal,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { signOut } from "@/lib/actions/auth";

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

function getInitial(name?: string) {
  return (name?.trim()?.[0] ?? "?").toUpperCase();
}

export function DashboardNav({
  storeName,
  userName,
  roleLabel,
}: {
  storeName?: string;
  userName?: string;
  roleLabel?: string;
}) {
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Mobile Bottom Navigation */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 flex items-stretch justify-around border-t border-border bg-card pb-safe px-1 pt-1.5 pb-1.5">
        {links.slice(0, 3).map((link) => {
          const isActive = isLinkActive(pathname, link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 transition-colors active:scale-95",
                isActive ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-medium">{t(link.key)}</span>
            </Link>
          );
        })}

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <button
                type="button"
                className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-muted-foreground transition-colors active:scale-95"
              />
            }
          >
            <MoreHorizontal className="h-5 w-5" />
            <span className="text-[10px] font-medium">{tCommon("more")}</span>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-2xl border-border bg-card px-4 pb-8 pt-6 h-auto border-t">
            <div className="mb-3 px-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {storeName || t("mobileEyebrow")}
              </p>
            </div>
            <nav className="flex flex-col gap-1">
              {links.slice(3).map((link) => {
                const isActive = isLinkActive(pathname, link.href);
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold transition-colors active:scale-95",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    {t(link.key)}
                  </Link>
                );
              })}
              <Link
                href="/dashboard/settings"
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold transition-colors active:scale-95",
                  pathname === "/dashboard/settings"
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-muted"
                )}
              >
                {tCommon("settings")}
              </Link>
              <button
                type="button"
                onClick={() => signOut()}
                className="mt-1 flex items-center gap-3 rounded-lg border-t border-dashed border-border px-3 py-3 text-sm font-semibold text-destructive"
              >
                <LogOut className="h-5 w-5" />
                {tCommon("signOut")}
              </button>
            </nav>
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop Sidebar */}
      <nav className="hidden sm:flex h-screen w-52 shrink-0 sticky top-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar px-3 py-4 text-sidebar-foreground">
        <div className="flex items-center gap-2.5 px-2 pb-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-sm font-bold text-primary-foreground">
            Rx
          </div>
          <div className="min-w-0">
            <p className="font-heading text-base font-bold leading-tight">{tCommon("appName")}</p>
            {storeName ? (
              <p className="truncate text-[10.5px] text-muted-foreground">{storeName}</p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto text-[13.5px]">
          {links.map((link) => {
            const isActive = isLinkActive(pathname, link.href);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {t(link.key)}
              </Link>
            );
          })}
          <Link
            href="/dashboard/settings"
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium transition-colors",
              pathname === "/dashboard/settings"
                ? "bg-primary text-primary-foreground font-semibold"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            )}
          >
            {tCommon("settings")}
          </Link>
        </div>

        <div className="mt-auto flex flex-col gap-2 border-t border-sidebar-border pt-3">
          <div className="flex items-center gap-2 px-1">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-[11px] font-bold text-primary">
              {getInitial(userName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold leading-tight">{userName}</p>
              <p className="truncate text-[10px] capitalize text-muted-foreground">{roleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            className="rounded-lg border border-sidebar-border py-1.5 text-[11.5px] font-semibold text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            {tCommon("signOut")}
          </button>
        </div>
      </nav>
    </>
  );
}
