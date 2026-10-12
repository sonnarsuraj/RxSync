"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Thin top progress bar for every in-app navigation — the instant "got your
 * click" signal, before the destination's loading.tsx skeleton (or the page
 * itself) can paint. The App Router has no router events, so this starts on
 * any same-origin link click and finishes when the URL actually changes.
 *
 * Also starts on `rxsync:navigation-start` (dispatch it before a programmatic
 * router.push) so non-link navigations get the same feedback.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const trickle = useRef<ReturnType<typeof setInterval> | null>(null);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = useRef(false);

  function clearTimers() {
    if (trickle.current) clearInterval(trickle.current);
    if (safety.current) clearTimeout(safety.current);
    trickle.current = null;
    safety.current = null;
  }

  function finish() {
    if (!active.current) return;
    active.current = false;
    clearTimers();
    setProgress(100);
    setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 250);
  }

  function start() {
    if (active.current) return;
    active.current = true;
    clearTimers();
    setVisible(true);
    setProgress(12);
    // Ease toward 90% and wait there — the real finish is the URL change.
    trickle.current = setInterval(() => {
      setProgress((p) => (p < 90 ? p + (90 - p) * 0.12 : p));
    }, 200);
    // Never leave a stuck bar (cancelled navigation, same-URL click, error).
    safety.current = setTimeout(finish, 12_000);
  }

  // URL changed → navigation committed.
  useEffect(() => {
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      start();
    }
    const onManual = () => start();
    document.addEventListener("click", onClick, true);
    window.addEventListener("rxsync:navigation-start", onManual);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("rxsync:navigation-start", onManual);
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[0.1875rem]"
      style={{ opacity: visible ? 1 : 0, transition: "opacity 200ms ease" }}
    >
      <div
        className="h-full bg-primary shadow-[0_0_8px_var(--primary)]"
        style={{ width: `${progress}%`, transition: "width 200ms ease" }}
      />
    </div>
  );
}

/** Start the top bar before a programmatic navigation (router.push). */
export function signalNavigationStart() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("rxsync:navigation-start"));
}
