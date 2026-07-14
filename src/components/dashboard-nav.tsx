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
  Pill,
  MoreHorizontal,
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

export function DashboardNav({ storeName }: { storeName?: string }) {
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Mobile Bottom Navigation */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around border-t bg-card pb-safe pt-2 px-2 pb-2 shadow-[0_-4px_10px_rgba(0,0,0,0.05)]">
        {links.slice(0, 3).map((link) => {
          const isActive = isLinkActive(pathname, link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "flex flex-col items-center justify-center gap-1 min-w-[4rem] rounded-lg p-2 transition-colors active:scale-95",
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className={cn("h-5 w-5", isActive && "fill-primary/20")} />
              <span className="text-[10px] font-medium">{t(link.key)}</span>
            </Link>
          );
        })}
        
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <button
                type="button"
                className="flex flex-col items-center justify-center gap-1 min-w-[4rem] rounded-lg p-2 text-muted-foreground hover:text-foreground transition-colors active:scale-95"
              />
            }
          >
            <MoreHorizontal className="h-5 w-5" />
            <span className="text-[10px] font-medium">{tCommon("more")}</span>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-2xl px-4 pb-8 pt-6 h-auto border-t-0">
             <div className="mb-4 px-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {storeName || t("mobileEyebrow")}
                </p>
              </div>
              <nav className="grid grid-cols-2 gap-2">
                {links.slice(3).map((link) => {
                  const isActive = isLinkActive(pathname, link.href);
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors active:scale-95",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-foreground"
                      )}
                    >
                      <Icon className="h-5 w-5" />
                      {t(link.key)}
                    </Link>
                  );
                })}
              </nav>
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop Sidebar */}
      <nav className="hidden sm:flex flex-col w-64 border-r bg-card h-screen sticky top-0 shrink-0">
        <div className="p-6">
           <div className="flex items-center gap-3 mb-1">
             <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
               <Pill className="h-4 w-4" />
             </div>
             <span className="font-heading text-xl font-bold tracking-tight">
               {tCommon("appName")}
             </span>
           </div>
           {storeName && (
             <p className="text-xs font-medium text-muted-foreground ml-11">
               {storeName}
             </p>
           )}
        </div>
        
        <div className="flex-1 px-3 py-2 flex flex-col gap-1 overflow-y-auto">
          {links.map((link) => {
            const isActive = isLinkActive(pathname, link.href);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all group",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className={cn("h-4 w-4", isActive ? "" : "group-hover:scale-110 transition-transform")} />
                {t(link.key)}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
