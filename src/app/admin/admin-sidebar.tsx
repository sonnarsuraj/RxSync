"use client";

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
} from "lucide-react";
import { cn } from "@/lib/utils";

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
    title: "Platform Limits",
    href: "/admin/system",
    icon: Gauge,
  },
];

export function AdminSidebar({ openFeedbackCount = 0, openErrorCount = 0 }: { openFeedbackCount?: number; openErrorCount?: number }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-2 w-64 p-4 border-r border-border min-h-screen bg-background hidden md:flex">
      <div className="mb-4">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Platform Admin
        </h2>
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
