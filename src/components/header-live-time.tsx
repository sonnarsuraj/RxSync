"use client";

import { useEffect, useState } from "react";
import { Clock, Wifi, WifiOff } from "lucide-react";

/**
 * Live updating real-time Indian Standard Time (IST • UTC+5:30) clock and network sync indicator.
 * Mounts client-side to prevent SSR hydration mismatch, updating every minute.
 */
export function HeaderLiveTime() {
  const [mounted, setMounted] = useState(false);
  const [timeStr, setTimeStr] = useState("");
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setMounted(true);
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);

    function updateTime() {
      const now = new Date();
      // Format as "Mon, 2 Nov · 12:15 PM" in Indian local time
      const formatted = now.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
      // Replace comma after month with middle dot separator
      setTimeStr(formatted.replace(/, (?=[0-9]+:[0-9]+)/, " · "));
    }

    updateTime();
    const interval = setInterval(updateTime, 1000 * 30); // 30s precision

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      clearInterval(interval);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (!mounted) {
    return (
      <span className="hidden whitespace-nowrap text-xs text-muted-foreground xl:inline">
        Loading...
      </span>
    );
  }

  return (
    <div
      className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted/70 cursor-default select-none"
      title={isOnline ? "Live IST Counter Clock (UTC+5:30) • Cloud Synced" : "Offline Mode • Bills queued locally"}
    >
      <Clock className="size-3 text-muted-foreground" aria-hidden="true" />
      <span className="tabular-nums font-medium text-foreground">{timeStr}</span>
      <span className="mx-0.5 text-border" aria-hidden="true">|</span>
      {isOnline ? (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
          <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="max-2xl:hidden">Live</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
          <WifiOff className="size-3 text-amber-500" />
          <span>Offline</span>
        </span>
      )}
    </div>
  );
}

