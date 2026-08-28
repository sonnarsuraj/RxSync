"use client";

import { useEffect, useState } from "react";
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
  Settings,
  MoreHorizontal,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  TrendingUp,
  Wallet,
  BookOpen,
  Banknote,
  ReceiptText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/actions/auth";
import { QuickRecordPaymentDialog } from "@/app/dashboard/customers/quick-record-payment-dialog";
import { QuickRecordSupplierPaymentDialog } from "@/app/dashboard/suppliers/quick-record-supplier-payment-dialog";

const links = [
  { href: "/dashboard", key: "dashboard" as const, icon: LayoutDashboard },
  { href: "/dashboard/inventory", key: "inventory" as const, icon: Package },
  { href: "/dashboard/billing", key: "billing" as const, icon: Receipt },
  { href: "/dashboard/purchases", key: "purchases" as const, icon: ShoppingCart },
  { href: "/dashboard/suppliers", key: "suppliers" as const, icon: Truck },
  { href: "/dashboard/customers", key: "customers" as const, icon: Users },
  { href: "/dashboard/reports", key: "reports" as const, icon: BarChart3 },
  { href: "/dashboard/daily-collection", key: "dailyCollection" as const, icon: Banknote },
  { href: "/dashboard/gross-profit", key: "grossProfit" as const, icon: TrendingUp },
  { href: "/dashboard/expenses", key: "expenses" as const, icon: ReceiptText },
  { href: "/dashboard/outstanding", key: "outstanding" as const, icon: Wallet },
  { href: "/dashboard/ledger", key: "ledger" as const, icon: BookOpen },
];

type QuickPaymentKind = "customers" | "suppliers";

type NavChild =
  | { kind: "link"; href: string; label: string }
  | { kind: "action"; quickPayment: QuickPaymentKind; label: string };

function isLinkActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
}

function getInitial(name?: string) {
  return (name?.trim()?.[0] ?? "?").toUpperCase();
}

// Only Customers/Suppliers/Billing expand today — a plain function keyed on
// `link.key` is simpler than generalizing the whole `links` array's shape for
// three entries. Suppliers collapses back to a single plain link (no expand,
// no payment shortcut) when the caller can't record supplier payments,
// mirroring the same canEditInventory gate suppliers/page.tsx already
// enforces on its own row-level "Record Payment" button — the nav shortcut
// must not grant a capability that doesn't exist elsewhere in the app.
function getChildrenFor(
  key: string,
  canRecordSupplierPayment: boolean,
  t: ReturnType<typeof useTranslations>,
): NavChild[] | null {
  if (key === "customers") {
    return [
      { kind: "link", href: "/dashboard/customers", label: t("customerList") },
      { kind: "action", quickPayment: "customers", label: t("recordPayment") },
    ];
  }
  if (key === "suppliers") {
    if (!canRecordSupplierPayment) return null;
    return [
      { kind: "link", href: "/dashboard/suppliers", label: t("supplierList") },
      { kind: "action", quickPayment: "suppliers", label: t("recordPayment") },
    ];
  }
  if (key === "billing") {
    // "Billing History" reuses the Reports page's existing All Invoices tab
    // (search, export, detailed export already live there) rather than a new
    // page — every completed sale already lands there.
    return [
      { kind: "link", href: "/dashboard/billing", label: t("newSale") },
      { kind: "link", href: "/dashboard/reports?tab=invoices", label: t("billingHistory") },
    ];
  }
  return null;
}

export function DashboardNav({
  storeName,
  userName,
  roleLabel,
  canRecordSupplierPayment,
}: {
  storeName?: string;
  userName?: string;
  roleLabel?: string;
  canRecordSupplierPayment: boolean;
}) {
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [quickPayment, setQuickPayment] = useState<QuickPaymentKind | null>(null);
  // Only records *explicit* user toggles — whether a section shows open is
  // computed at render time as `override ?? isLinkActive(...)` wherever it's
  // read, so a section is open by default while its route is active and
  // stays however the user last set it if they've touched the toggle,
  // without needing an effect to keep it in sync with `pathname` on every
  // navigation.
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const saved = localStorage.getItem("sidebar-collapsed");
    if (saved === "true") setIsCollapsed(true);
  }, []);

  function toggleCollapse() {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem("sidebar-collapsed", nextState.toString());
  }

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
                const children = getChildrenFor(link.key, canRecordSupplierPayment, t);

                if (children) {
                  const isOpen = expandedOverrides[link.key] ?? isActive;
                  return (
                    <Collapsible
                      key={link.href}
                      open={isOpen}
                      onOpenChange={(next) => setExpandedOverrides((prev) => ({ ...prev, [link.key]: next }))}
                    >
                      <CollapsibleTrigger
                        render={
                          <button
                            type="button"
                            className={cn(
                              "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-sm font-semibold transition-colors active:scale-95",
                              isActive ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"
                            )}
                          />
                        }
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="h-5 w-5" />
                          {t(link.key)}
                        </span>
                        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", isOpen && "rotate-180")} />
                      </CollapsibleTrigger>
                      <CollapsiblePanel className="flex flex-col gap-0.5 overflow-hidden pl-8">
                        {children.map((child) =>
                          child.kind === "link" ? (
                            <Link
                              key={child.href}
                              href={child.href}
                              onClick={() => setOpen(false)}
                              className={cn(
                                "rounded-lg px-3 py-2.5 text-sm font-medium transition-colors active:scale-95",
                                isLinkActive(pathname, child.href)
                                  ? "text-primary"
                                  : "text-muted-foreground hover:bg-muted"
                              )}
                            >
                              {child.label}
                            </Link>
                          ) : (
                            <button
                              key={child.quickPayment}
                              type="button"
                              onClick={() => {
                                setQuickPayment(child.quickPayment);
                                setOpen(false);
                              }}
                              className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted active:scale-95"
                            >
                              {child.label}
                            </button>
                          )
                        )}
                      </CollapsiblePanel>
                    </Collapsible>
                  );
                }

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
                <Settings className="h-5 w-5" />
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
      <nav
        className={cn(
          "hidden sm:flex h-screen shrink-0 sticky top-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar py-4 text-sidebar-foreground transition-all duration-300",
          isCollapsed ? "w-16 px-2 text-center" : "w-52 px-3"
        )}
      >
        <div className="relative flex items-center gap-2.5 px-2 pb-4">
          {!isCollapsed ? (
            <div className="min-w-0 flex-1">
              <p className="font-heading text-xl font-black leading-tight tracking-tight text-[#14532d]">
                Rx<span className="text-[#84cc16]">Sync</span>
              </p>
              {storeName ? (
                <p className="truncate text-[10.5px] text-muted-foreground mt-0.5">{storeName}</p>
              ) : null}
            </div>
          ) : (
            <p className="font-heading text-base font-black leading-tight tracking-tight text-[#14532d] mx-auto">
              Rx<span className="text-[#84cc16]">S</span>
            </p>
          )}

          <button
            onClick={toggleCollapse}
            className={cn(
              "absolute top-1 right-[-12px] flex h-6 w-6 items-center justify-center rounded-full border border-sidebar-border bg-sidebar shadow-sm text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors z-10",
              isCollapsed && "right-[-12px]"
            )}
            title={isCollapsed ? tCommon("expand") : tCommon("collapse")}
          >
            {isCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto text-[13.5px] mt-2">
          {links.map((link) => {
            const isActive = isLinkActive(pathname, link.href);
            const Icon = link.icon;
            const children = getChildrenFor(link.key, canRecordSupplierPayment, t);

            if (children && isCollapsed) {
              return (
                <DropdownMenu key={link.href}>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        title={t(link.key)}
                        className={cn(
                          "flex items-center justify-center rounded-lg py-2 px-0 font-medium transition-colors",
                          isActive
                            ? "bg-primary text-primary-foreground font-semibold"
                            : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                        )}
                      />
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent side="right" align="start">
                    {children.map((child) =>
                      child.kind === "link" ? (
                        <DropdownMenuItem key={child.href} render={<Link href={child.href} />}>
                          {child.label}
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem key={child.quickPayment} onClick={() => setQuickPayment(child.quickPayment)}>
                          {child.label}
                        </DropdownMenuItem>
                      )
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            }

            if (children) {
              const isOpen = expandedOverrides[link.key] ?? isActive;
              return (
                <Collapsible
                  key={link.href}
                  open={isOpen}
                  onOpenChange={(next) => setExpandedOverrides((prev) => ({ ...prev, [link.key]: next }))}
                >
                  <CollapsibleTrigger
                    render={
                      <button
                        type="button"
                        className={cn(
                          "flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 font-medium transition-colors",
                          isActive
                            ? "bg-primary text-primary-foreground font-semibold"
                            : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                        )}
                      />
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {t(link.key)}
                    </span>
                    <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", isOpen && "rotate-180")} />
                  </CollapsibleTrigger>
                  <CollapsiblePanel className="flex flex-col gap-0.5 overflow-hidden pl-8">
                    {children.map((child) =>
                      child.kind === "link" ? (
                        <Link
                          key={child.href}
                          href={child.href}
                          className={cn(
                            "rounded-lg px-3 py-1.5 transition-colors",
                            isLinkActive(pathname, child.href)
                              ? "text-primary font-semibold"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {child.label}
                        </Link>
                      ) : (
                        <button
                          key={child.quickPayment}
                          type="button"
                          onClick={() => setQuickPayment(child.quickPayment)}
                          className="rounded-lg px-3 py-1.5 text-left text-muted-foreground transition-colors hover:text-foreground"
                        >
                          {child.label}
                        </button>
                      )
                    )}
                  </CollapsiblePanel>
                </Collapsible>
              );
            }

            return (
              <Link
                key={link.href}
                href={link.href}
                title={isCollapsed ? t(link.key) : undefined}
                className={cn(
                  "flex items-center rounded-lg py-2 font-medium transition-colors",
                  isCollapsed ? "justify-center px-0" : "gap-2.5 px-3",
                  isActive
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isCollapsed && t(link.key)}
              </Link>
            );
          })}
          <Link
            href="/dashboard/settings"
            title={isCollapsed ? tCommon("settings") : undefined}
            className={cn(
              "flex items-center rounded-lg py-2 font-medium transition-colors",
              isCollapsed ? "justify-center px-0" : "gap-2.5 px-3",
              pathname === "/dashboard/settings"
                ? "bg-primary text-primary-foreground font-semibold"
                : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            )}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!isCollapsed && tCommon("settings")}
          </Link>
        </div>

        <div className="mt-auto flex flex-col gap-2 border-t border-sidebar-border pt-3">
          <div className={cn("flex items-center px-1", isCollapsed ? "justify-center" : "gap-2")}>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-[11px] font-bold text-primary">
              {getInitial(userName)}
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold leading-tight">{userName}</p>
                <p className="truncate text-[10px] capitalize text-muted-foreground">{roleLabel}</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            title={isCollapsed ? tCommon("signOut") : undefined}
            className={cn(
              "rounded-lg border border-sidebar-border py-1.5 transition-colors hover:bg-sidebar-accent hover:text-foreground flex items-center justify-center",
              isCollapsed ? "px-0 text-muted-foreground" : "text-[11.5px] font-semibold text-muted-foreground"
            )}
          >
            {isCollapsed ? <LogOut className="h-4 w-4" /> : tCommon("signOut")}
          </button>
        </div>
      </nav>

      <QuickRecordPaymentDialog
        open={quickPayment === "customers"}
        onOpenChange={(o) => setQuickPayment(o ? "customers" : null)}
      />
      <QuickRecordSupplierPaymentDialog
        open={quickPayment === "suppliers"}
        onOpenChange={(o) => setQuickPayment(o ? "suppliers" : null)}
      />
    </>
  );
}
