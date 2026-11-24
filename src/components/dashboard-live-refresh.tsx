"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

/** How often an open, visible dashboard re-reads its figures, and the minimum age before coming back to it does. */
const EVERY_MS = 5 * 60 * 1000;
const STALE_ON_RETURN_MS = 60 * 1000;

/**
 * Keeps an open dashboard current (a counter PC often leaves it open all day): re-reads the page every 5 minutes while
 * the tab is visible and online, and when the tab comes back after more than a minute away. router.refresh() re-runs
 * the server render only; open dialogs and other client state stay as they are.
 *
 * Render exactly ONE per page (the phone and desktop dashboards are both mounted, CSS shows one); show the time with
 * <DashboardUpdatedStamp> wherever it fits the layout.
 */
export function DashboardAutoRefresh({ renderedAt }: { renderedAt: string }) {
  const router = useRouter();
  const last = useRef(Date.parse(renderedAt));

  // Every server render hands down a new timestamp: count from the latest one (a manual refresh included).
  useEffect(() => {
    last.current = Date.parse(renderedAt);
  }, [renderedAt]);

  useEffect(() => {
    const canRefresh = () => document.visibilityState === "visible" && navigator.onLine !== false;
    const refreshIfOlderThan = (ms: number) => {
      if (canRefresh() && Date.now() - last.current >= ms) {
        last.current = Date.now(); // don't fire again while this refresh is in flight
        router.refresh();
      }
    };
    const timer = window.setInterval(() => refreshIfOlderThan(EVERY_MS), 30_000);
    const onVisible = () => refreshIfOlderThan(STALE_ON_RETURN_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [router]);

  return null;
}

/** "● Live · Updated 10:42 AM ↻": when the figures were read, with a button to read them again now. */
export function DashboardUpdatedStamp({ renderedAt, className }: { renderedAt: string; className?: string }) {
  const t = useTranslations("DashboardLive");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The clock label is computed after mount, so the server and browser never disagree about the time zone (hydration).
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- formatted in the browser on purpose (see above)
    setLabel(
      new Date(renderedAt)
        .toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true })
        .toUpperCase(),
    );
  }, [renderedAt]);

  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      // Says both what it shows (the time) and what it does; a bare "Refresh" label would hide the time from screen readers.
      aria-label={label ? `${t("updated", { time: label })}. ${t("refresh")}` : t("refresh")}
      title={t("refresh")}
      className={cn(
        "group inline-flex items-center gap-1.5 rounded-full text-[0.6875rem] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-70",
        className,
      )}
    >
      <span className="relative flex size-1.5" aria-hidden>
        <span className="absolute inline-flex size-full rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
      </span>
      <span className="tabular-nums">{pending ? t("updating") : label ? t("updated", { time: label }) : t("live")}</span>
      <RefreshCw className={cn("size-3 shrink-0 transition-transform group-hover:rotate-45", pending && "motion-safe:animate-spin")} strokeWidth={2} aria-hidden />
    </button>
  );
}
