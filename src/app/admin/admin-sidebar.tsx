"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Store,
  Megaphone,
  LifeBuoy,
  ShieldCheck,
  Pill,
  Activity,
  IndianRupee,
  HeartPulse,
  Gauge,
  Mail,
  Bug,
  MessageCircleQuestion,
  LogOut,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand-logo";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SignOutDialog } from "@/components/sign-out-dialog";
import { OPEN_MENU_EVENT } from "@/lib/menu-events";

const adminNavItems = [
  {
    title: "Overview",
    href: "/admin",
    icon: BarChart3,
  },
  {
    title: "Stores",
    href: "/admin/stores",
    icon: Store,
  },
  {
    title: "Payments",
    href: "/admin/payments",
    icon: IndianRupee,
  },
  {
    title: "Store Health",
    href: "/admin/health",
    icon: HeartPulse,
  },
  {
    title: "Audit Logs",
    href: "/admin/audit-logs",
    icon: ShieldCheck,
  },
  {
    title: "Master Catalog",
    href: "/admin/catalog",
    icon: Pill,
  },
  {
    title: "Analytics",
    href: "/admin/analytics",
    icon: Activity,
  },
  {
    title: "Announcements",
    href: "/admin/announcements",
    icon: Megaphone,
  },
  {
    title: "Emails",
    href: "/admin/emails",
    icon: Mail,
  },
  {
    title: "Feedback",
    href: "/admin/feedback",
    icon: LifeBuoy,
  },
  {
    title: "Errors",
    href: "/admin/errors",
    icon: Bug,
  },
  {
    title: "Assistant misses",
    href: "/admin/chat-misses",
    icon: MessageCircleQuestion,
  },
  {
    title: "Platform Limits",
    href: "/admin/system",
    icon: Gauge,
  },
];

export function AdminSidebar({ openFeedbackCount = 0, openErrorCount = 0 }: { openFeedbackCount?: number; openErrorCount?: number }) {
  const pathname = usePathname();

  return (
    <nav className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-2 overflow-y-auto border-r border-border bg-background p-4 md:flex">
      <div className="mb-4 flex items-center justify-between gap-2 border-b border-border/60 pb-3">
        <Link href="/admin" className="inline-flex items-center">
          <BrandLogo size="md" priority />
        </Link>
        <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
          Admin
        </span>
      </div>
      
      <div className="flex-1 space-y-1">
        {adminNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || (item.href !== "/admin" && pathname?.startsWith(item.href));
          
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all hover:bg-muted/60",
                isActive ? "bg-primary/10 text-primary hover:bg-primary/15" : "text-muted-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              {item.title}
              {item.href === "/admin/feedback" && openFeedbackCount > 0 ? (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive/15 px-1.5 text-xs font-semibold text-destructive">
                  {openFeedbackCount}
                </span>
              ) : null}
              {item.href === "/admin/errors" && openErrorCount > 0 ? (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive/15 px-1.5 text-xs font-semibold text-destructive">
                  {openErrorCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

const adminGroups: { label: string; hrefs: string[] }[] = [
  { label: "Overview", hrefs: ["/admin", "/admin/analytics"] },
  { label: "Stores & money", hrefs: ["/admin/stores", "/admin/payments", "/admin/health"] },
  { label: "Platform", hrefs: ["/admin/catalog", "/admin/announcements", "/admin/emails", "/admin/audit-logs", "/admin/system"] },
  { label: "Support", hrefs: ["/admin/feedback", "/admin/errors", "/admin/chat-misses"] },
];

/**
 * Admin menu for phones and small tablets (< md, where the sidebar is hidden). The hamburger in the top bar (shared
 * header, dispatches OPEN_MENU_EVENT) opens this right-hand drawer with every admin section, grouped, with the
 * feedback/error counts. It replaces the old horizontally scrolling strip of chips.
 */
export function AdminMobileNav({ openFeedbackCount = 0, openErrorCount = 0 }: { openFeedbackCount?: number; openErrorCount?: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);

  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener(OPEN_MENU_EVENT, openMenu);
    return () => window.removeEventListener(OPEN_MENU_EVENT, openMenu);
  }, []);

  const byHref = new Map(adminNavItems.map((i) => [i.href, i]));
  const isActive = (href: string) => pathname === href || (href !== "/admin" && !!pathname?.startsWith(href));

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" showCloseButton={false} className="gap-0 p-0 data-[side=right]:w-[min(88vw,22rem)] md:hidden">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <div className="flex min-w-0 items-center gap-2.5">
              <BrandLogo size="sm" iconSize={22} />
              <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wider text-primary">Admin</span>
              <SheetTitle className="sr-only">Admin menu</SheetTitle>
            </div>
            <SheetClose
              render={
                <button
                  type="button"
                  aria-label="Close menu"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted active:scale-95"
                />
              }
            >
              <X className="size-5" />
            </SheetClose>
          </div>

          <nav aria-label="Admin sections" className="flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-3 py-3">
            {adminGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-0.5 pb-1">
                <p className="px-3 pb-1 pt-3 text-[0.6875rem] font-bold uppercase tracking-wider text-muted-foreground">{group.label}</p>
                {group.hrefs.map((href) => {
                  const item = byHref.get(href);
                  if (!item) return null;
                  const Icon = item.icon;
                  const active = isActive(href);
                  const badge = href === "/admin/feedback" ? openFeedbackCount : href === "/admin/errors" ? openErrorCount : 0;
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors active:scale-[0.98]",
                        active ? "bg-accent font-semibold text-accent-foreground" : "text-foreground hover:bg-muted"
                      )}
                    >
                      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                        <Icon className="size-4" />
                      </span>
                      <span className="flex-1">{item.title}</span>
                      {badge > 0 ? (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive/15 px-1.5 text-xs font-semibold text-destructive">{badge}</span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => {
                // Close the menu first so two modal layers never stack, then open the dialog once it has closed.
                setOpen(false);
                window.setTimeout(() => setSignOutOpen(true), 250);
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold text-destructive transition-colors hover:bg-destructive/5 active:scale-[0.98]"
            >
              <LogOut className="size-4" />
              Sign out
            </button>
          </div>
        </SheetContent>
      </Sheet>
      <SignOutDialog open={signOutOpen} onOpenChange={setSignOutOpen} />
    </>
  );
}
