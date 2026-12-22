"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Shrinks the 794px bill to fit a narrower screen (iPad / tablet), so the whole bill shows without sideways
 * scrolling. Screen only: printing resets it (print:[zoom:1]), and the hidden frame that makes the WhatsApp PDF
 * is left at full size.
 */
export function FitSheet({ children, width = 794 }: { children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.self !== window.top) return;
    const fit = () => {
      const room = el.parentElement?.clientWidth ?? width;
      el.style.setProperty("--fit", String(Math.min(1, Math.max(0.4, (room - 8) / width))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={ref} className="[zoom:var(--fit,1)] print:[zoom:1]">
      {children}
    </div>
  );
}
