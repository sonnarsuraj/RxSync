"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLL_COOKIE, type Roll } from "./roll";

// Module-level on purpose: assigning document.cookie inside a component trips the react-hooks immutability rule.
function rememberRoll(value: Roll) {
  document.cookie = `${ROLL_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function ReceiptPrintButton({ saleId, roll }: { saleId: number; roll: Roll }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function choose(next: Roll) {
    if (next === roll) return;
    rememberRoll(next);
    const params = new URLSearchParams(searchParams);
    params.set("roll", String(next));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <>
      <Link
        href={`/dashboard/sales/${saleId}/invoice`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> A4 Invoice
      </Link>
      <div role="group" aria-label="Roll width" className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
        {([80, 58] as const).map((w) => (
          <button
            key={w}
            type="button"
            title={w === 80 ? "3 inch roll (80 mm)" : "2 inch roll (58 mm)"}
            aria-pressed={roll === w}
            onClick={() => choose(w)}
            className={cn(
              "rounded-md px-2 py-1 text-xs font-semibold transition-colors",
              roll === w ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {w} mm
          </button>
        ))}
      </div>
      <button
        onClick={() => window.print()}
        type="button"
        className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
      >
        <Printer className="h-4 w-4" /> Print
      </button>
    </>
  );
}
