"use client";

import { useEffect, useState, useCallback } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const SCROLL_THRESHOLD = 280;
const CIRCUMFERENCE = 100.53; // 2 * π * 16

/**
 * Unobtrusive, accessible "Scroll to top" floating button for long height pages.
 * Supports desktop (positioned above assistant button with hover micro-animation),
 * iPad/tablets (touch corner placement), and mobile phones (above bottom nav / POS dock).
 * Includes an SVG scroll-depth progress ring that smoothly fills as the user scrolls down.
 */
export function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const pathname = usePathname();
  const t = useTranslations("Common");

  const isBilling =
    pathname?.startsWith("/dashboard/billing") ||
    /^\/dashboard\/sales\/\d+\/edit/.test(pathname ?? "");

  // Reset visibility immediately upon client route transitions
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the button on every client route change
    setVisible(false);
    setProgress(0);
  }, [pathname]);

  useEffect(() => {
    let ticking = false;

    const checkScroll = () => {
      const windowY =
        window.scrollY ||
        document.documentElement.scrollTop ||
        document.body.scrollTop ||
        0;
      const mainEl = document.querySelector("main");
      const mainY = mainEl ? mainEl.scrollTop : 0;
      const currentY = Math.max(windowY, mainY);

      const windowScrollable = Math.max(
        0,
        Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) -
          window.innerHeight
      );
      const mainScrollable = mainEl ? Math.max(0, mainEl.scrollHeight - mainEl.clientHeight) : 0;
      const totalScrollable = Math.max(windowScrollable, mainScrollable, 1);

      const ratio = Math.min(1, Math.max(0, currentY / totalScrollable));
      setProgress(ratio);
      setVisible(currentY > SCROLL_THRESHOLD);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(checkScroll);
        ticking = true;
      }
    };

    // Capture element-level scroll (e.g. <main overflow-y-auto>) as well as window scroll
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    // Initial check in case user loaded or restored position down the page
    checkScroll();

    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const scrollToTop = useCallback(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const behavior: ScrollBehavior = prefersReducedMotion ? "auto" : "smooth";

    window.scrollTo({ top: 0, behavior });
    document.documentElement.scrollTo({ top: 0, behavior });
    document.body.scrollTo({ top: 0, behavior });

    const mains = document.querySelectorAll("main, [data-scroll-container]");
    mains.forEach((el) => {
      try {
        el.scrollTo({ top: 0, behavior });
      } catch {
        el.scrollTop = 0;
      }
    });

    (document.activeElement as HTMLElement)?.blur?.();
  }, []);

  const label = t("scrollToTop");
  const strokeDashoffset = CIRCUMFERENCE - progress * CIRCUMFERENCE;

  return (
    <button
      type="button"
      data-scroll-to-top
      suppressHydrationWarning
      onClick={scrollToTop}
      aria-label={label}
      title={label}
      className={cn(
        "group fixed z-40 print:hidden flex size-9 sm:size-10 items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-md backdrop-blur-md outline-none transition-all duration-200 select-none",
        "hover:border-primary/40 hover:bg-accent/80 hover:shadow-lg active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
        "right-4 sm:right-6",
        // Mobile phone positioning: clears mobile bottom nav bar (or POS sticky dock on billing)
        isBilling
          ? "bottom-[calc(8rem+env(safe-area-inset-bottom))]"
          : "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]",
        // iPad and tablets (touch): no bottom nav and no chat launcher, sits cleanly in corner
        "sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))]",
        // Desktop with mouse: sits neatly above the chat assistant launcher
        "[@media(pointer:fine)]:md:bottom-[calc(5.25rem+env(safe-area-inset-bottom))]",
        visible
          ? "opacity-100 translate-y-0 pointer-events-auto"
          : "opacity-0 translate-y-3 pointer-events-none"
      )}
    >
      {/* Scroll depth progress circle */}
      <svg
        className="pointer-events-none absolute inset-0 size-full -rotate-90 p-0.5"
        viewBox="0 0 36 36"
        aria-hidden="true"
      >
        <circle
          cx="18"
          cy="18"
          r="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          className="text-border/40"
        />
        <circle
          cx="18"
          cy="18"
          r="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className="text-primary transition-[stroke-dashoffset] duration-150 ease-out"
        />
      </svg>

      <ArrowUp className="size-4 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:text-primary group-active:translate-y-0 text-foreground/80 stroke-[2.25]" />
    </button>
  );
}
