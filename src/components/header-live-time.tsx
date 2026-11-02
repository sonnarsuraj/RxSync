"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * The header's quiet clock. Normally it is just grey text with today's date and time in India time ("Mon, 2 Nov · 12:29 pm"),
 * shown only where there is room (xl and up). Status is shown only when it matters: if the connection drops, an amber
 * "Offline" chip appears at every width (a cloud billing app cannot save a bill without a connection) and disappears again
 * when it comes back. Nothing pulses or says "Live" when everything is fine.
 *
 * The time is filled in after the page loads (the server does not know the visitor's clock) and refreshes every 30 seconds.
 */
export function HeaderLiveTime() {
  const [timeStr, setTimeStr] = useState<string | null>(null);
  // Browser online/offline state read the supported way (no setState in an effect); the server always renders "online".
  const isOnline = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  useEffect(() => {
    function updateTime() {
      const formatted = new Date().toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      });
      // "Mon, 2 Nov, 12:29 pm" -> "Mon, 2 Nov · 12:29 pm"
      setTimeStr(formatted.replace(/, (?=[0-9]+:[0-9]+)/, " · "));
    }

    updateTime();
    const interval = setInterval(updateTime, 30_000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      {!isOnline ? (
        <span
          role="status"
          title="No internet connection: a bill cannot be saved until it is back."
          className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-700 max-sm:hidden dark:text-amber-400"
        >
          <WifiOff className="size-3.5" aria-hidden="true" />
          Offline
        </span>
      ) : null}
      {/* The placeholder keeps the header from jumping when the time appears after load. */}
      {timeStr ? (
        <span className="hidden whitespace-nowrap text-xs tabular-nums text-muted-foreground xl:inline" suppressHydrationWarning>
          {timeStr}
        </span>
      ) : (
        <span className="hidden h-4 w-[8.5rem] xl:inline-block" aria-hidden="true" />
      )}
    </>
  );
}
