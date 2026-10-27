"use client";

import { useEffect, useRef, useState } from "react";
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
  ClipboardList,
  DatabaseBackup,
  Landmark,
  Newspaper,
  Lightbulb,
  ShieldCheck,
  MessageCircle,
  X,
} from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import { OPEN_ASSISTANT_EVENT } from "@/components/assistant-trigger";
import { OPEN_MENU_EVENT } from "@/lib/menu-events";
import { getNavBadges, type NavBadges } from "@/lib/actions/nav-badges";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { SignOutDialog } from "@/components/sign-out-dialog";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
import { QuickRecordPaymentDialog } from "@/app/dashboard/customers/quick-record-payment-dialog";
import { QuickRecordSupplierPaymentDialog } from "@/app/dashboard/suppliers/quick-record-supplier-payment-dialog";

type NavItem = {
  href: string;
  key: string;
  icon: React.ElementType;
  /** Hidden from everyone but the store owner. */
  ownerOnly?: boolean;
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
      { href: "/dashboard/orders", key: "orders", icon: ClipboardList },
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
      { href: "/dashboard/accounts", key: "accounts", icon: Landmark },
    ],
  },
  {
    categoryKey: "categoryTools",
    items: [
      { href: "/dashboard/digest", key: "digest", icon: Newspaper },
      { href: "/dashboard/insights", key: "insights", icon: Lightbulb },
      { href: "/dashboard/compliance", key: "compliance", icon: ShieldCheck },
      { href: "/dashboard/backup", key: "backup", icon: DatabaseBackup, ownerOnly: true },
    ],
  },
];

const allLinks: NavItem[] = navSections.flatMap((s) => s.items);

// The phone's bottom bar: the four places used all day. Everything else is in the menu.
const bottomLinks: NavItem[] = ["dashboard", "billing", "inventory", "customers"]
  .map((key) => allLinks.find((l) => l.key === key))
  .filter((l): l is NavItem => !!l);

/** Dispatched on window by the top-bar hamburger to open the mobile menu sheet (defined in lib/menu-events.ts). */
export { OPEN_MENU_EVENT };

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

/**
 * Sub-menu items: active on their own page or on a record page under it (/customers/123), but not on a sibling feature
 * page that merely shares the prefix (/customers/promises is not "Customer list").
 */
function isChildActive(pathname: string, href: string) {
  if (pathname === href) return true;
  if (!pathname.startsWith(href + "/")) return false;
  return /^\d+$/.test(pathname.slice(href.length + 1).split("/")[0]);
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
  const [badges, setBadges] = useState<NavBadges>({ lowStock: 0, outstanding: 0, openOrders: 0, chequesDue: 0, promisesDue: 0 });
  const isOwner = roleLabel === "owner";
  const visibleSections = navSections.map((sec) => ({
    ...sec,
    items: sec.items.filter((i) => (canViewCost || i.key !== "grossProfit") && (!i.ownerOnly || isOwner)),
  }));

  // The dashboard home's menu button (header pill) asks for the same menu this bar's "More" opens.
  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener(OPEN_MENU_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_MENU_EVENT, openMenu);
  }, []);

  // Live counts for the menu, fetched after first paint so they never delay a page.
  // Refreshed at most once a minute while navigating (it runs several queries), and a failed or offline call is ignored.
  const badgesAt = useRef(0);
  useEffect(() => {
    if (Date.now() - badgesAt.current < 60_000) return;
    badgesAt.current = Date.now();
    let alive = true;
    getNavBadges()
      .then((b) => {
        if (alive) setBadges(b);
      })
      .catch(() => {
        badgesAt.current = 0;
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
    ) : key === "orders" && badges.openOrders > 0 ? (
      <NavBadge kind="warn">{badges.openOrders} Open</NavBadge>
    ) : key === "accounts" && badges.chequesDue > 0 ? (
      <NavBadge kind="warn">{badges.chequesDue} Due</NavBadge>
    ) : key === "customers" && badges.promisesDue > 0 ? (
      <NavBadge kind="warn">{badges.promisesDue} Due</NavBadge>
    ) : null;

  useEffect(() => {
    // Read after mount: localStorage doesn't exist while the server renders.
    const saved = localStorage.getItem("sidebar-collapsed");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "true") setIsCollapsed(true);
  }, []);

  function toggleCollapse() {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem("sidebar-collapsed", nextState.toString());
  }

  return (
    <>
      {/* Mobile bottom bar: the four places used all day. Everything else is in the menu (hamburger in the top bar). */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 flex items-stretch justify-around border-t border-border bg-card px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
        {bottomLinks.map((link) => {
          const isActive = isLinkActive(pathname, link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 transition-colors active:scale-95",
                isActive ? "text-primary" : "text-muted-foreground"
              )}
            >
              <NavLinkFeedback>
                <Icon className="h-5 w-5" />
                <span className="text-[0.6875rem] font-medium">{t(link.key)}</span>
              </NavLinkFeedback>
            </Link>
          );
        })}
      </div>

      {/* Mobile menu: slides in from the right, where the hamburger lives. Big touch rows, grouped like the sidebar,
          the assistant one tap away, sign-out pinned to the bottom. Closes on a link, the backdrop, the X or Esc. */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" showCloseButton={false} className="gap-0 p-0 data-[side=right]:w-[min(88vw,22rem)] sm:hidden">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {getInitial(userName)}
              </span>
              <div className="min-w-0">
                <SheetTitle className="truncate font-heading text-[0.9375rem] font-bold leading-tight">{storeName || t("mobileTitle")}</SheetTitle>
                <p className="truncate text-xs capitalize text-muted-foreground">
                  {userName ? `${userName} · ` : ""}
                  {roleLabel}
                </p>
              </div>
            </div>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label={t("menuClose")}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted active:scale-95"
                />
              }
            >
              <X className="size-5" />
            </SheetClose>
          </div>

          <nav aria-label={t("mobileTitle")} className="flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-3 py-3">
            <SupportWhatsAppLink variant="row" storeName={storeName} className="mb-1" onClick={() => setOpen(false)} />
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                window.setTimeout(() => window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT)), 250);
              }}
              className="mb-2 flex min-h-14 w-full items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5 text-left transition-colors hover:bg-primary/10 active:scale-[0.98]"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <MessageCircle className="size-4.5" />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[0.9375rem] font-semibold">{t("assistantTitle")}</span>
                <span className="block truncate text-xs text-muted-foreground">{t("assistantSub")}</span>
              </span>
            </button>

            {visibleSections.map((sec) => (
              <div key={sec.categoryKey} className="flex flex-col gap-0.5 pb-1">
                <p className="px-3 pb-1 pt-3 text-[0.6875rem] font-bold uppercase tracking-wider text-muted-foreground">{t(sec.categoryKey)}</p>
                {sec.items.map((link) => {
                  const isActive = isLinkActive(pathname, link.href);
                  const Icon = link.icon;
                  const children = getChildrenFor(link.key, canRecordSupplierPayment, t);
                  const row = cn(
                    "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors active:scale-[0.98]",
                    isActive ? "bg-accent font-semibold text-accent-foreground" : "text-foreground hover:bg-muted"
                  );
                  const tile = (
                    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", isActive ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                      <Icon className="size-4" />
                    </span>
                  );

                  if (children) {
                    const isOpen = expandedOverrides[link.key] ?? isActive;
                    return (
                      <Collapsible
                        key={link.href}
                        open={isOpen}
                        onOpenChange={(next) => setExpandedOverrides((prev) => ({ ...prev, [link.key]: next }))}
                      >
                        <CollapsibleTrigger render={<button type="button" className={row} />}>
                          {tile}
                          <span className="flex-1 text-left">{t(link.key)}</span>
                          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                        </CollapsibleTrigger>
                        <CollapsiblePanel className="ml-7 flex flex-col gap-0.5 overflow-hidden border-l border-border pl-2">
                          {children.map((child) =>
                            child.kind === "link" ? (
                              <Link
                                key={child.href}
                                href={child.href}
                                onClick={() => setOpen(false)}
                                className={cn(
                                  "flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors active:scale-[0.98]",
                                  isChildActive(pathname, child.href) ? "bg-accent/60 font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                )}
                              >
                                <NavLinkFeedback>
                                  {child.label}
                                  
                                </NavLinkFeedback>
                              </Link>
                            ) : (
                              <button
                                key={child.quickPayment}
                                type="button"
                                onClick={() => {
                                  setQuickPayment(child.quickPayment);
                                  setOpen(false);
                                }}
                                className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.98]"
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
                    <Link key={link.href} href={link.href} onClick={() => setOpen(false)} aria-current={isActive ? "page" : undefined} className={row}>
                      <NavLinkFeedback>
                        {tile}
                        <span className="flex-1">{t(link.key)}</span>
                        {badgeFor(link.key)}
                      </NavLinkFeedback>
                    </Link>
                  );
                })}
              </div>
            ))}

            <div className="mt-1 border-t border-border pt-2">
              <Link
                href="/dashboard/settings"
                onClick={() => setOpen(false)}
                className={cn(
                  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors active:scale-[0.98]",
                  pathname.startsWith("/dashboard/settings") ? "bg-accent font-semibold text-accent-foreground" : "text-foreground hover:bg-muted"
                )}
              >
                <NavLinkFeedback>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Settings className="size-4" />
                  </span>
                  {tCommon("settings")}
                </NavLinkFeedback>
              </Link>
            </div>
          </nav>

          <div className="border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => {
                // Close the menu first so two modal layers never stack, and open the dialog only once the menu has
                // finished closing (same-tick opens get dismissed by the menu's focus restoration).
                setOpen(false);
                window.setTimeout(() => setSignOutOpen(true), 250);
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-destructive transition-colors hover:bg-destructive/5 active:scale-[0.98]"
            >
              <LogOut className="size-4" />
              {tCommon("signOut")}
            </button>
          </div>
        </SheetContent>
      </Sheet>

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
              <BrandLogo size="md" showIcon={false} />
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
            aria-label={isCollapsed ? tCommon("expand") : tCommon("collapse")}
            aria-expanded={!isCollapsed}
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
                              <NavLinkFeedback>{child.label}</NavLinkFeedback>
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
                                isChildActive(pathname, child.href)
                                  ? "text-primary font-semibold"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <NavLinkFeedback>{child.label}</NavLinkFeedback>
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
                      "flex items-center rounded-lg py-1.5 font-medium transition-colors outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/50",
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
          <SupportWhatsAppLink variant="row" compact={isCollapsed} storeName={storeName} />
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
