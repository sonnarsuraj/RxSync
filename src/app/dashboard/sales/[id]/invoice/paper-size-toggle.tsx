"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { PAPER_COOKIE, type Paper } from "./paper";

const OPTIONS: { value: Paper; label: string; hint: string }[] = [
  { value: "a4", label: "A4", hint: "Full A4 sheet, standing (portrait)" },
  { value: "a5", label: "A5 Landscape", hint: "Half sheet lying sideways (A5 landscape, 210 x 148 mm)" },
  { value: "a5p", label: "A5 Portrait", hint: "Half sheet standing up (A5 portrait, 148 x 210 mm): smaller text" },
];

// Module-level on purpose: assigning document.cookie inside a component trips the
// react-hooks immutability rule even though this only ever runs from a click handler.
function rememberPaper(value: Paper) {
  document.cookie = `${PAPER_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function PaperSizeToggle({ paper }: { paper: Paper }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function choose(next: Paper) {
    if (next === paper) return;
    rememberPaper(next);
    const params = new URLSearchParams(searchParams);
    params.set("paper", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <div role="group" aria-label="Paper size" className="inline-flex flex-wrap items-center rounded-lg border border-border bg-muted/40 p-0.5 print:hidden">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.hint}
          aria-pressed={paper === o.value}
          onClick={() => choose(o.value)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap",
            paper === o.value ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
