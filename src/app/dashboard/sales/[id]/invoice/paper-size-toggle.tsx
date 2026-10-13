"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/** Remembers the chosen paper size for this browser, so the next invoice opens the same way. */
export const PAPER_COOKIE = "rx_invoice_paper";

const OPTIONS = [
  { value: "a4", label: "A4", hint: "Full A4 sheet (portrait)" },
  { value: "a5", label: "A5", hint: "Half sheet, A5 landscape: short bills use half the paper" },
] as const;

// Module-level on purpose: assigning document.cookie inside a component trips the
// react-hooks immutability rule even though this only ever runs from a click handler.
function rememberPaper(value: "a4" | "a5") {
  document.cookie = `${PAPER_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function PaperSizeToggle({ paper }: { paper: "a4" | "a5" }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function choose(next: "a4" | "a5") {
    if (next === paper) return;
    rememberPaper(next);
    const params = new URLSearchParams(searchParams);
    params.set("paper", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <div role="group" aria-label="Paper size" className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 print:hidden">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.hint}
          aria-pressed={paper === o.value}
          onClick={() => choose(o.value)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
            paper === o.value ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
