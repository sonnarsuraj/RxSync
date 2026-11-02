"use client";

import { useState } from "react";
import { PauseCircle } from "lucide-react";
import { useHeldBills } from "@/components/dashboard/use-held-bills";
import { DashboardHeldBillsSheet } from "@/components/dashboard/dashboard-held-bills-sheet";

export function HeaderHeldBills({ storeId }: { storeId?: number | null }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const bills = useHeldBills(storeId ?? 0);

  if (!storeId || bills.length === 0) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 transition-all cursor-pointer animate-in fade-in"
        title={`${bills.length} suspended bill${bills.length > 1 ? "s" : ""} at counter. Click to resume.`}
      >
        <PauseCircle className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <span className="whitespace-nowrap">{bills.length} Held</span>
      </button>

      <DashboardHeldBillsSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        bills={bills}
      />
    </>
  );
}

