"use client";

import { useEffect, useRef } from "react";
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
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand-logo";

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
    title: "Brand Assets",
    href: "/admin/brand-assets",
    icon: Sparkles,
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
          <BrandLogo variant="header" width={130} />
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

/**
 * Phones and small tablets (< md) have no sidebar, so the admin gets a horizontally scrollable strip of
 * the same sections under the header. The active section is scrolled into view.
 */
export function AdminMobileNav({ openFeedbackCount = 0, openErrorCount = 0 }: { openFeedbackCount?: number; openErrorCount?: number }) {
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [pathname]);

  return (
    <nav
      aria-label="Admin sections"
      className="sticky top-14 z-20 -mx-4 mt-3 flex gap-1.5 overflow-x-auto border-b border-border bg-background px-4 py-2 sm:-mx-6 sm:px-6 md:hidden"
    >
      {adminNavItems.map((item) => {
        const Icon = item.icon;
        const isActive = pathname === item.href || (item.href !== "/admin" && pathname?.startsWith(item.href));
        const badge =
          item.href === "/admin/feedback" ? openFeedbackCount : item.href === "/admin/errors" ? openErrorCount : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            ref={isActive ? activeRef : undefined}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
              isActive
                ? "border-primary/30 bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:bg-muted/60",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {item.title}
            {badge > 0 ? (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive/15 px-1 text-[10px] font-bold text-destructive">
                {badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

