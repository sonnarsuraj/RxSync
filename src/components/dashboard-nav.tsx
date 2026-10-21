"use client";

import { useEffect, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand-logo";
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
  BellRing,
} from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { getNavBadges, type NavBadges } from "@/lib/actions/nav-badges";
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
import { SignOutDialog } from "@/components/sign-out-dialog";
import { QuickRecordPaymentDialog } from "@/app/dashboard/customers/quick-record-payment-dialog";
import { QuickRecordSupplierPaymentDialog } from "@/app/dashboard/suppliers/quick-record-supplier-payment-dialog";

type NavItem = {
  href: string;
  key: string;
  icon: React.ElementType;
};

type NavSection = {
  categoryKey: string;
  items: NavItem[];
};

const navSections: NavSection[] = [
  {
    categoryKey: "categoryCounter",
    items: [
      { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
      { href: "/dashboard/billing", key: "billing", icon: Receipt },
      { href: "/dashboard/inventory", key: "inventory", icon: Package },
      { href: "/dashboard/purchases", key: "purchases", icon: ShoppingCart },
    ],
  },
  {
    categoryKey: "categoryContacts",
    items: [
      { href: "/dashboard/customers", key: "customers", icon: Users },
      { href: "/dashboard/refills", key: "refills", icon: BellRing },
      { href: "/dashboard/suppliers", key: "suppliers", icon: Truck },
    ],
  },
  {
    categoryKey: "categoryFinance",
    items: [
      { href: "/dashboard/reports", key: "reports", icon: BarChart3 },
      { href: "/dashboard/daily-collection", key: "dailyCollection", icon: Banknote },
      { href: "/dashboard/gross-profit", key: "grossProfit", icon: TrendingUp },
      { href: "/dashboard/expenses", key: "expenses", icon: ReceiptText },
      { href: "/dashboard/outstanding", key: "outstanding", icon: Wallet },
      { href: "/dashboard/ledger", key: "ledger", icon: BookOpen },
    ],
  },
];

const allLinks: NavItem[] = navSections.flatMap((s) => s.items);

/** Dispatched on window by the dashboard home header to open the mobile menu sheet. */
export const OPEN_MENU_EVENT = "rxsync:open-menu";

type QuickPaymentKind = "customers" | "suppliers";

type NavChild =
  | { kind: "link"; href: string; label: string }
  | { kind: "action"; quickPayment: QuickPaymentKind; label: string };

function isLinkActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);
}

/** Small pill after a menu label: amber for things to look at ("6 Low", "₹5,480"), emerald for "Live". */
function NavBadge({ kind, children }: { kind: "warn" | "live"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "ml-auto shrink-0 whitespace-nowrap rounded-full px-2 py-px text-[0.6875rem] font-semibold tabular-nums",
        kind === "warn" ? "bg-amber-100 dark:bg-amber-400/15 text-warning" : "bg-primary/10 text-primary",
      )}
    >
      {children}
    </span>
  );
}

function getInitial(name?: string) {
  return (name?.trim()?.[0] ?? "?").toUpperCase();
}

// Dashboard routes are all dynamic (auth-gated, DB-backed), so a tap can sit
// waiting on a server round trip with the old screen still fully visible —
// exactly what reads as "did my tap register?" on a slow mobile connection.
// useLinkStatus flips true the instant a Link is clicked and false once the
// navigation commits, independent of how long the destination page itself
// takes — this is the immediate "yes, got it" feedback; loading.tsx files
// per-route handle the rest of the wait once navigation is underway.
// `display: contents` keeps this invisible to the parent's flex layout.
function NavLinkFeedback({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className={cn("contents transition-opacity", pending && "opacity-50 animate-pulse")}>
      {children}
    </span>
  );
}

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
  canViewCost,
}: {
  storeName?: string;
  userName?: string;
  roleLabel?: string;
  canRecordSupplierPayment: boolean;
  /** False for staff: Gross Profit redirects them away, so don't offer the link. */
  canViewCost: boolean;
}) {
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [quickPayment, setQuickPayment] = useState<QuickPaymentKind | null>(null);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [badges, setBadges] = useState<NavBadges>({ lowStock: 0, outstanding: 0 });
  const visibleSections = canViewCost
    ? navSections
    : navSections.map((sec) => ({ ...sec, items: sec.items.filter((i) => i.key !== "grossProfit") }));

  // The dashboard home's menu button (header pill) asks for the same menu this bar's "More" opens.
  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener(OPEN_MENU_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_MENU_EVENT, openMenu);
  }, []);

  // Live counts for the menu, fetched after first paint so they never delay a page.
  useEffect(() => {
    let alive = true;
    getNavBadges().then((b) => {
      if (alive) setBadges(b);
    });
    return () => {
      alive = false;
    };
  }, [pathname]);

  const badgeFor = (key: string) =>
    key === "inventory" && badges.lowStock > 0 ? (
      <NavBadge kind="warn">{badges.lowStock} Low</NavBadge>
    ) : key === "outstanding" && badges.outstanding > 0 ? (
      <NavBadge kind="warn">{formatCurrency(badges.outstanding).replace(/\.00$/, "")}</NavBadge>
    ) : null;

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
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 flex items-stretch justify-around border-t border-border bg-card px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
        {allLinks.slice(0, 3).map((link) => {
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
              <NavLinkFeedback>
                <Icon className="h-5 w-5" />
                <span className="text-[0.625rem] font-medium">{t(link.key)}</span>
              </NavLinkFeedback>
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
            <span className="text-[0.625rem] font-medium">{tCommon("more")}</span>
          </SheetTrigger>
          <SheetContent side="bottom" className="rounded-t-2xl border-border bg-card px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-6 h-auto border-t">
            <div className="mb-3 flex items-center justify-between gap-2 pl-2 pr-9">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">
                {storeName || t("mobileEyebrow")}
              </p>
              <BrandLogo size="sm" iconSize={20} />
            </div>
            <nav className="flex flex-col gap-3 max-h-[70vh] overflow-y-auto">
              {visibleSections.map((sec) => (
                <div key={sec.categoryKey} className="flex flex-col gap-1">
                  <p className="px-2 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground/70">
                    {t(sec.categoryKey)}
                  </p>
                  {sec.items.map((link) => {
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
                                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors active:scale-95",
                                  isActive ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted"
                                )}
                              />
                            }
                          >
                            <span className="flex items-center gap-3">
                              <Icon className="h-4 w-4" />
                              {t(link.key)}
                            </span>
                            <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", isOpen && "rotate-180")} />
                          </CollapsibleTrigger>
                          <CollapsiblePanel className="ml-6 flex flex-col gap-0.5 overflow-hidden border-l border-border pl-2.5">
                            {children.map((child) =>
                              child.kind === "link" ? (
                                <Link
                                  key={child.href}
                                  href={child.href}
                                  onClick={() => setOpen(false)}
                                  className={cn(
                                    "flex items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors active:scale-95",
                                    isLinkActive(pathname, child.href)
                                      ? "text-primary"
                                      : "text-muted-foreground hover:bg-muted"
                                  )}
                                >
                                  <NavLinkFeedback>{child.label}{child.href === "/dashboard/billing" ? <NavBadge kind="live">Live</NavBadge> : null}</NavLinkFeedback>
                                </Link>
                              ) : (
                                <button
                                  key={child.quickPayment}
                                  type="button"
                                  onClick={() => {
                                    setQuickPayment(child.quickPayment);
                                    setOpen(false);
                                  }}
                                  className="rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted active:scale-95"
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
                          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors active:scale-95",
                          isActive
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-muted"
                        )}
                      >
                        <NavLinkFeedback>
                          <Icon className="h-4 w-4" />
                          {t(link.key)}
                          {badgeFor(link.key)}
                        </NavLinkFeedback>
                      </Link>
                    );
                  })}
                </div>
              ))}

              <div className="pt-2 border-t border-border flex flex-col gap-1">
                <Link
                  href="/dashboard/settings"
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors active:scale-95",
                    pathname === "/dashboard/settings"
                      ? "bg-accent text-accent-foreground"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <NavLinkFeedback>
                    <Settings className="h-4 w-4" />
                    {tCommon("settings")}
                  </NavLinkFeedback>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    // Close the drawer first so two modal layers never stack, and open the
                    // dialog only once the drawer has finished closing (same-tick opens get
                    // dismissed by the drawer's focus restoration).
                    setOpen(false);
                    window.setTimeout(() => setSignOutOpen(true), 250);
                  }}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-destructive"
                >
                  <LogOut className="h-4 w-4" />
                  {tCommon("signOut")}
                </button>
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop Sidebar */}
      <nav
        className={cn(
          "hidden sm:flex h-dvh shrink-0 sticky top-0 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar py-4 text-sidebar-foreground transition-all duration-300",
          isCollapsed ? "w-16 px-2 text-center" : "w-56 px-3"
        )}
      >
        <div className="relative flex items-center gap-2.5 px-2 pb-3">
          {!isCollapsed ? (
            <div className="min-w-0 flex-1">
              <BrandLogo size="md" iconSize={26} />
              {storeName ? (
                <p className="truncate text-[0.65625rem] text-muted-foreground mt-1">{storeName}</p>
              ) : null}
            </div>
          ) : (
            <div className="mx-auto flex items-center justify-center py-0.5" title="RxSync">
              <BrandLogo size="sm" iconSize={24} iconOnly />
            </div>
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

        {/* Collapsed mode needs more clearance than expanded: the expand/collapse
            toggle is an absolutely-positioned circle poking out of the header's
            bottom-right corner, and at the 64px collapsed width it visually
            crowds the first (often active/colored) nav icon with only mt-1 —
            confirmed via a real screenshot, not just spacing math. */}
        <div className={cn("flex flex-1 flex-col gap-3 overflow-y-auto text-[0.8125rem]", isCollapsed ? "mt-4" : "mt-1")}>
          {visibleSections.map((sec, secIdx) => (
            <div key={sec.categoryKey} className="flex flex-col gap-0.5">
              {!isCollapsed ? (
                <p className="px-3 pt-2 pb-1 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground/60">
                  {t(sec.categoryKey)}
                </p>
              ) : secIdx > 0 ? (
                <div className="my-1.5 mx-2 border-t border-sidebar-border/60" />
              ) : null}

              {sec.items.map((link) => {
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
                                ? "bg-accent text-accent-foreground font-semibold"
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
                              <NavLinkFeedback>{child.label}{child.href === "/dashboard/billing" ? <NavBadge kind="live">Live</NavBadge> : null}</NavLinkFeedback>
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
                              "flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-1.5 font-medium transition-colors",
                              isActive
                                ? "bg-accent text-accent-foreground font-semibold"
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
                      <CollapsiblePanel className="ml-5 flex flex-col gap-0.5 overflow-hidden border-l border-border pl-2.5">
                        {children.map((child) =>
                          child.kind === "link" ? (
                            <Link
                              key={child.href}
                              href={child.href}
                              className={cn(
                                "flex items-center rounded-lg px-3 py-1 transition-colors text-xs",
                                isLinkActive(pathname, child.href)
                                  ? "text-primary font-semibold"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <NavLinkFeedback>{child.label}{child.href === "/dashboard/billing" ? <NavBadge kind="live">Live</NavBadge> : null}</NavLinkFeedback>
                            </Link>
                          ) : (
                            <button
                              key={child.quickPayment}
                              type="button"
                              onClick={() => setQuickPayment(child.quickPayment)}
                              className="rounded-lg px-3 py-1 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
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
                      "flex items-center rounded-lg py-1.5 font-medium transition-colors",
                      isCollapsed ? "justify-center px-0" : "gap-2.5 px-3",
                      isActive
                        ? "bg-accent text-accent-foreground font-semibold"
                        : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                    )}
                  >
                    <NavLinkFeedback>
                      <Icon className="h-4 w-4 shrink-0" />
                      {!isCollapsed && t(link.key)}
                      {!isCollapsed && badgeFor(link.key)}
                    </NavLinkFeedback>
                  </Link>
                );
              })}
            </div>
          ))}

          <div className="pt-2 border-t border-sidebar-border/60">
            <Link
              href="/dashboard/settings"
              title={isCollapsed ? tCommon("settings") : undefined}
              className={cn(
                "flex items-center rounded-lg py-1.5 font-medium transition-colors",
                isCollapsed ? "justify-center px-0" : "gap-2.5 px-3",
                pathname === "/dashboard/settings"
                  ? "bg-accent text-accent-foreground font-semibold"
                  : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              )}
            >
              <NavLinkFeedback>
                <Settings className="h-4 w-4 shrink-0" />
                {!isCollapsed && tCommon("settings")}
              </NavLinkFeedback>
            </Link>
          </div>
        </div>

        <div className="mt-auto flex flex-col gap-2 border-t border-sidebar-border pt-3">
          <div className={cn("flex items-center px-1", isCollapsed ? "justify-center" : "gap-2")}>
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-[0.6875rem] font-bold text-primary">
              {getInitial(userName)}
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold leading-tight">{userName}</p>
                <p className="truncate text-[0.625rem] capitalize text-muted-foreground">{roleLabel}</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSignOutOpen(true)}
            title={isCollapsed ? tCommon("signOut") : undefined}
            className={cn(
              "rounded-lg border border-sidebar-border py-1.5 transition-colors hover:bg-sidebar-accent hover:text-foreground flex items-center justify-center gap-1.5",
              isCollapsed ? "px-0 text-muted-foreground" : "text-[0.71875rem] font-semibold text-muted-foreground"
            )}
          >
            {isCollapsed ? <LogOut className="h-4 w-4" /> : tCommon("signOut")}
          </button>
        </div>
      </nav>

      <SignOutDialog open={signOutOpen} onOpenChange={setSignOutOpen} />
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
