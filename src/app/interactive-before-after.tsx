"use client";

import { useState } from "react";
import { X, Check, ArrowRight, Zap, RefreshCcw } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

const COMPARISON_ROWS = [
  {
    id: "udhaar",
    category: "Udhaar & Credit Ledgers",
    before: "Flip through a paper diary to find a customer's udhaar balance during billing rush.",
    after: "Customer's exact balance & ledger pops up the moment you search their name.",
  },
  {
    id: "gst",
    category: "GST & Invoicing",
    before: "Add up GST by hand or in a separate Excel sheet for every single bill.",
    after: "CGST and SGST calculated backward from MRP automatically on every item.",
  },
  {
    id: "fefo",
    category: "Inventory & Expiry",
    before: "Walk the shelves to notice what's about to run out or expire.",
    after: "Dashboard automatically flags low stock and expiring items 30 days ahead.",
  },
  {
    id: "fefo",
    category: "Batch Selection",
    before: "Retype invoice format, batch numbers, and expiry dates manually.",
    after: "FEFO algorithm automatically picks the earliest-expiring batch every time.",
  },
  {
    id: "gst",
    category: "Month-End Tax Filing",
    before: "Scramble for 2 days assembling paper bills for your CA at filing time.",
    after: "GSTR-1 and GSTR-3B Excel reports export ready in 1 click whenever CA asks.",
  },
];

type FilterMode = "all" | "udhaar" | "gst" | "fefo";

export function InteractiveBeforeAfter() {
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  const filteredRows = filterMode === "all" 
    ? COMPARISON_ROWS 
    : COMPARISON_ROWS.filter((r) => r.id === filterMode);

  return (
    <div className="w-full max-w-4xl mx-auto rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-[0_20px_50px_-16px_rgba(51,41,28,0.22)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-5 mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Zap className="h-3.5 w-3.5" /> Smart Comparison Matrix
          </span>
          <h3 className="font-heading text-xl font-black text-foreground mt-1">
            Manual Counter Hassles vs RxSync Automation
          </h3>
        </div>

        {/* Filter Category Segmented Control */}
        <div className="flex items-center gap-1 bg-secondary/80 p-1 rounded-xl border border-border overflow-x-auto no-scrollbar">
          {(
            [
              { id: "all", label: "All (5)" },
              { id: "udhaar", label: "Udhaar" },
              { id: "gst", label: "GST & Tax" },
              { id: "fefo", label: "FEFO & Expiry" },
            ] satisfies { id: FilterMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                filterMode === tab.id
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {filteredRows.map((row) => (
          <div key={row.category} className="grid grid-cols-1 sm:grid-cols-2 transition-colors hover:bg-secondary/30">
            {/* Manual Paper Method */}
            <div className="flex items-start gap-3 p-4 sm:p-5 sm:border-r sm:border-border">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive mt-0.5">
                <X className="h-3.5 w-3.5 font-bold" />
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-destructive/80">
                  {row.category} (Old Way)
                </span>
                <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground mt-0.5">
                  {row.before}
                </p>
              </div>
            </div>

            {/* RxSync Automated Method */}
            <div className="flex items-start gap-3 bg-primary/5 p-4 sm:p-5">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary mt-0.5">
                <Check className="h-3.5 w-3.5 font-bold" />
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-primary">
                  RxSync Smart Counter
                </span>
                <p className="text-xs sm:text-sm leading-relaxed text-foreground font-semibold mt-0.5">
                  {row.after}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex justify-center">
        <Button
          size="lg"
          render={<Link href="/signup" />}
          className="group gap-2 px-8 font-extrabold shadow-md bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer animate-pulse-glow"
        >
          <Zap className="h-4 w-4 text-accent" />
          Switch to RxSync Smart Counter
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Button>
      </div>
    </div>
  );
}
