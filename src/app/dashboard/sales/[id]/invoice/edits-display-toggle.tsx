"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Remembers the chosen view for this browser, so the next edited bill opens the same way. */
export const EDITS_COOKIE = "rx_invoice_edits";

// Module-level: assigning document.cookie inside a component trips the react-hooks immutability rule.
function rememberView(value: "clean" | "marked") {
  document.cookie = `${EDITS_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

/**
 * For a bill that was edited after it was made: print/share the CLEAN updated bill, or the same bill
 * with every change listed underneath ("With changes"). Display only: totals, stock and reports are
 * identical either way. Only rendered when the bill has been edited.
 */
export function EditsDisplayToggle({ view }: { view: "clean" | "marked" }) {
  const t = useTranslations("EditBill");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function choose(next: "clean" | "marked") {
    if (next === view) return;
    rememberView(next);
    const params = new URLSearchParams(searchParams);
    params.set("edits", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <div role="group" aria-label={t("history.viewLabel")} className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 print:hidden">
      {(["clean", "marked"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          title={v === "clean" ? t("history.viewCleanHint") : t("history.viewMarkedHint")}
          onClick={() => choose(v)}
          className={cn(
            "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
            view === v ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {v === "clean" ? t("history.viewClean") : t("history.viewMarked")}
        </button>
      ))}
    </div>
  );
}
