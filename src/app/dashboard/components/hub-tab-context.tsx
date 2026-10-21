"use client";

import { createContext, useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type HubTab = "lowStock" | "refills" | "returns";

type HubTabState = { tab: HubTab; setTab: (tab: HubTab) => void };

const HubTabContext = createContext<HubTabState | null>(null);

export function HubTabProvider({ value, children }: { value: HubTabState; children: ReactNode }) {
  return <HubTabContext.Provider value={value}>{children}</HubTabContext.Provider>;
}

export function useHubTab(): HubTabState {
  const ctx = useContext(HubTabContext);
  if (!ctx) throw new Error("useHubTab must be used inside the desktop dashboard");
  return ctx;
}

/**
 * A pill that jumps the Operations Hub to a tab and scrolls it into view. It lives here (not in attention-strip) so
 * server components that stream in later — like the refills count — can render one without being client components.
 */
export function HubTabPill({ tab, children, className }: { tab: HubTab; children: ReactNode; className?: string }) {
  const { setTab } = useHubTab();
  return (
    <button
      type="button"
      onClick={() => {
        setTab(tab);
        document.getElementById("desktop-ops-hub")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }}
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors hover:brightness-95 border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300",
        className,
      )}
    >
      {children}
    </button>
  );
}
