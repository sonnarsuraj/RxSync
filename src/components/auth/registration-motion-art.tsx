"use client";

import { useMemo } from "react";
import {
  Zap,
  ShieldCheck,
  FileCheck2,
  Lock,
  ArrowRight,
  CheckCircle2,
  Store,
  Receipt,
  Clock,
  Printer,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type RegistrationActiveField =
  | "storeName"
  | "ownerFullName"
  | "phone"
  | "password"
  | "confirmPassword"
  | "ownerEmail"
  | null;

interface RegistrationMotionArtProps {
  activeField?: RegistrationActiveField;
  storeName?: string;
  ownerName?: string;
  phone?: string;
  email?: string;
  className?: string;
}

/**
 * Standard Corporate Enterprise Showcase for RxSync authentication & onboarding.
 * Replaces cartoon animations with an authentic, high-grade B2B pharmacy software preview:
 * - Live POS Counter Terminal mockup showing real medicine billing & GST calculations.
 * - Dynamic store marquee reflecting user-typed store name & owner name in real time.
 * - 3 value pillars that only state what the product does today (fast billing, expiry control, GST and Schedule H).
 * - No testimonial: a quote is shown only when a real owner has given one. Every figure in the mock bill is sample data.
 */
export function RegistrationMotionArt({
  activeField = null,
  storeName = "",
  ownerName = "",
  phone = "",
  email = "",
  className,
}: RegistrationMotionArtProps) {
  const cleanStoreName = storeName.trim() || "Apex Medical & Healthcare";
  const cleanOwnerName = ownerName.trim() || "Pharmacist / Store Owner";
  const cleanPhone = phone.trim() || "98765 43210";

  return (
    <div
      className={cn(
        "relative flex w-full max-w-2xl flex-col gap-6 select-none",
        className,
      )}
    >
      {/* 1. Corporate Eyebrow & Value Proposition */}
      <div className="flex flex-col gap-2.5">
        <div className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
          <span className="size-2 rounded-full bg-emerald-500" />
          <span>BILLING</span>
          <span className="text-emerald-500/40">•</span>
          <span>STOCK</span>
          <span className="text-emerald-500/40">•</span>
          <span>GST</span>
          <span className="text-emerald-500/40">•</span>
          <span>UDHAAR</span>
        </div>

        <h2 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-foreground leading-tight">
          Built for the speed of modern Indian retail counters.
        </h2>

        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-xl">
          Everything your pharmacy needs to process peak-hour customer queues, eliminate expiry
          losses with batch and expiry tracking, and keep your GST invoices and Schedule H register in order.
        </p>
      </div>

      {/* 2. Interactive Enterprise POS Counter Terminal Mockup */}
      <div className="w-full rounded-2xl border border-border/80 bg-card shadow-2xl shadow-primary/5 overflow-hidden transition-all duration-300">
        {/* Terminal Titlebar */}
        <div className="flex items-center justify-between px-4 py-2.5 bg-muted/60 border-b border-border/80 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
              <span className="size-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
              <span className="size-2.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <span className="text-[11px] font-mono font-medium ml-1 text-foreground/80">
              RxSync POS Terminal · Counter 01
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Cloud Synced
            </span>
            <span className="text-border">|</span>
            <span className="font-mono">IST 11:45 AM</span>
          </div>
        </div>

        {/* Store & Cashier Metadata Bar */}
        <div className="p-3.5 sm:p-4 bg-background/50 border-b border-border/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-9 rounded-xl border border-primary/20 bg-primary/10 flex items-center justify-center text-primary shrink-0">
              <Store className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="font-heading text-sm sm:text-base font-bold text-foreground truncate">
                  {cleanStoreName}
                </p>
                {storeName.trim() && (
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                    Live
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                Sample bill • DL: MH-XX-000000 • GSTIN: 27AAAAA0000A1Z5 • Cashier: {cleanOwnerName.split(" ")[0]}
              </p>
            </div>
          </div>

          <div className="shrink-0 hidden sm:flex flex-col items-end text-right">
            <span className="font-mono text-xs font-bold text-foreground">Tax Invoice #0482</span>
            <span className="text-[10px] text-muted-foreground">Customer: +91 {cleanPhone}</span>
          </div>
        </div>

        {/* Live POS Sales Grid */}
        <div className="p-3.5 sm:p-4">
          <table className="w-full text-left text-xs font-sans">
            <thead>
              <tr className="border-b border-border/60 text-[10px] uppercase font-bold tracking-wider text-muted-foreground pb-1.5">
                <th className="pb-2 font-medium">Medicine & Batch</th>
                <th className="pb-2 text-center font-medium">Exp</th>
                <th className="pb-2 text-center font-medium">Qty</th>
                <th className="pb-2 text-right font-medium">MRP</th>
                <th className="pb-2 text-right font-medium">Net (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 font-mono text-[11px]">
              <tr>
                <td className="py-2 pr-2">
                  <div className="font-medium text-foreground">Augmentin 625 Duo</div>
                  <div className="text-[10px] text-muted-foreground font-sans">
                    Batch: <span className="font-mono font-medium">AUG-902</span> · Schedule H
                  </div>
                </td>
                <td className="py-2 text-center text-muted-foreground">11/27</td>
                <td className="py-2 text-center font-bold text-foreground">10</td>
                <td className="py-2 text-right text-muted-foreground">22.35</td>
                <td className="py-2 text-right font-semibold text-foreground">223.50</td>
              </tr>
              <tr>
                <td className="py-2 pr-2">
                  <div className="font-medium text-foreground">Pan-D Capsule</div>
                  <div className="text-[10px] text-muted-foreground font-sans">
                    Batch: <span className="font-mono font-medium">PND-114</span> · Safe 18m
                  </div>
                </td>
                <td className="py-2 text-center text-muted-foreground">08/28</td>
                <td className="py-2 text-center font-bold text-foreground">10</td>
                <td className="py-2 text-right text-muted-foreground">13.30</td>
                <td className="py-2 text-right font-semibold text-foreground">133.00</td>
              </tr>
              <tr>
                <td className="py-2 pr-2">
                  <div className="font-medium text-foreground">Dolo 650 Tablet</div>
                  <div className="text-[10px] text-muted-foreground font-sans">
                    Batch: <span className="font-mono font-medium">DL-552</span> · First-expiry batch
                  </div>
                </td>
                <td className="py-2 text-center text-muted-foreground">05/28</td>
                <td className="py-2 text-center font-bold text-foreground">20</td>
                <td className="py-2 text-right text-muted-foreground">3.10</td>
                <td className="py-2 text-right font-semibold text-foreground">62.00</td>
              </tr>
            </tbody>
          </table>

          {/* Bill Calculation & Quick Action Bar */}
          <div className="mt-3 pt-3 border-t border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/30 p-2.5 rounded-xl">
            <div className="flex items-center gap-2 text-[10px] font-sans text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="size-3" /> Barcode scan
              </span>
              <span>•</span>
              <span>GST 12% Auto-Split</span>
              <span>•</span>
              <span>Schedule H register</span>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 text-right">
              <div className="text-xs text-muted-foreground font-sans">
                Total Payable:
              </div>
              <div className="font-mono text-base font-bold text-foreground">
                ₹418.50
              </div>
            </div>
          </div>
        </div>

        {/* POS Keyboard Shortcut Bar */}
        <div className="px-4 py-2 bg-muted/60 border-t border-border/60 flex items-center justify-between text-[10px] text-muted-foreground font-mono">
          <div className="flex items-center gap-3">
            <span><strong className="text-foreground">F2</strong> Search</span>
            <span><strong className="text-foreground">F4</strong> Salt finder</span>
            <span><strong className="text-foreground">F8</strong> Checkout</span>
          </div>
          <span className="hidden sm:inline font-sans text-[10px] text-muted-foreground">
            Print 80mm thermal receipts or A4 invoices
          </span>
        </div>
      </div>

      {/* 3. Three Enterprise Value Pillars */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-border/80 bg-card p-3.5 flex flex-col gap-1.5 shadow-sm">
          <div className="size-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Zap className="size-4" />
          </div>
          <p className="font-heading text-xs font-bold text-foreground">
            Fast billing
          </p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Barcode scanning, a salt substitute finder, and your UPI QR to show the customer.
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-3.5 flex flex-col gap-1.5 shadow-sm">
          <div className="size-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <ShieldCheck className="size-4" />
          </div>
          <p className="font-heading text-xs font-bold text-foreground">
            Expiry control
          </p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Batch-wise stock with near-expiry alerts, so you can return medicines to the supplier in time.
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-3.5 flex flex-col gap-1.5 shadow-sm">
          <div className="size-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <FileCheck2 className="size-4" />
          </div>
          <p className="font-heading text-xs font-bold text-foreground">
            GST and Schedule H
          </p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            GST invoices and credit notes, the Schedule H/H1 register, and a record of every change to a bill.
          </p>
        </div>
      </div>

      {/* 5. Enterprise Security & Isolation Guarantee */}
      <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5 font-medium">
          <Lock className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Each store&apos;s data kept separate</span>
        </div>
        <div className="flex items-center gap-1.5 font-medium">
          <Clock className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Export your data any time</span>
        </div>
      </div>
    </div>
  );
}
