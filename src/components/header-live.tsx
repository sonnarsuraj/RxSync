"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell, CheckCircle2, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNavBadges } from "@/lib/use-nav-badges";
import { cn, formatCurrency } from "@/lib/utils";

/**
 * The status chip beside the store name. Green "Active" while the connection is up; amber "Offline" the moment it drops,
 * because RxSync is a cloud app and a bill can't be saved without a connection. The time is filled in after the page
 * loads (the server doesn't know the visitor's clock) and ticks every 30 seconds.
 */
export function HeaderStatus() {
  const t = useTranslations("Common");
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read navigator.onLine after mount; it does not exist on the server
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    setNow(new Date());
    const tick = window.setInterval(() => setNow(new Date()), 30_000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      window.clearInterval(tick);
    };
  }, []);

  return (
    <>
      <span
        role="status"
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold",
          online ? "border-primary/25 bg-primary/10 text-primary" : "border-warning/40 bg-warning/15 text-warning",
        )}
      >
        <span className={cn("size-1.5 rounded-full", online ? "bg-primary" : "bg-warning")} />
        {online ? t("statusActive") : t("statusOffline")}
      </span>
      {!online ? <span className="hidden truncate text-xs text-muted-foreground xl:inline">{t("statusOfflineHint")}</span> : null}
      {now ? (
        <span className="hidden whitespace-nowrap text-xs text-muted-foreground xl:inline" suppressHydrationWarning>
          {now.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
          {now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
        </span>
      ) : null}
    </>
  );
}

/** A bell that sums up what needs the owner today, with a one-tap link to each. Shares its numbers with the sidebar. */
export function HeaderAlerts({ className }: { className?: string }) {
  const t = useTranslations("Common");
  const pathname = usePathname();
  const badges = useNavBadges(pathname);
  const [open, setOpen] = useState(false);

  const items = [
    { key: "lowStock", href: "/dashboard/inventory", count: badges.lowStock, label: t("alertLowStock", { count: badges.lowStock }) },
    { key: "openOrders", href: "/dashboard/orders", count: badges.openOrders, label: t("alertOrders", { count: badges.openOrders }) },
    {
      key: "outstanding",
      href: "/dashboard/outstanding",
      count: badges.outstanding > 0 ? 1 : 0,
      label: t("alertOutstanding", { amount: formatCurrency(badges.outstanding).replace(/\.00$/, "") }),
    },
    { key: "chequesDue", href: "/dashboard/accounts/cheques", count: badges.chequesDue, label: t("alertCheques", { count: badges.chequesDue }) },
    { key: "promisesDue", href: "/dashboard/customers/promises", count: badges.promisesDue, label: t("alertPromises", { count: badges.promisesDue }) },
  ].filter((i) => i.count > 0);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={items.length > 0 ? t("alertsTitleCount", { count: items.length }) : t("alertsTitle")}
        className={cn(
          "relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          className,
        )}
      >
        <Bell className="size-[1.15rem]" />
        {items.length > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-amber-500 text-[0.625rem] font-bold leading-none text-white shadow-xs">
            {items.length}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <p className="border-b border-border px-3 py-2 text-xs font-semibold text-muted-foreground">{t("alertsTitle")}</p>
        {items.length === 0 ? (
          <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 shrink-0 text-primary" />
            {t("alertsNone")}
          </div>
        ) : (
          <ul className="py-1">
            {items.map((i) => (
              <li key={i.key}>
                <Link
                  href={i.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-muted"
                >
                  <span className="min-w-0">{i.label}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
