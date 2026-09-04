"use client";

import { useState } from "react";
import { ArrowDown, Check, Zap, Sparkles, RefreshCw } from "lucide-react";

export function InteractiveMathWidget() {
  const [mrp, setMrp] = useState<number>(100);
  const [gstRate, setGstRate] = useState<number>(5);

  const gstAmount = mrp * (gstRate / (100 + gstRate));
  const taxable = mrp - gstAmount;
  const halfGst = gstAmount / 2;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 w-full max-w-5xl mx-auto">
      {/* FEFO Batch Picking Interactive Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:shadow-md hover:border-primary/40">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary uppercase">
            <Sparkles className="h-3 w-3" /> FEFO Logic
          </span>
          <span className="font-mono text-xs text-muted-foreground">Auto-Picked</span>
        </div>

        <h3 className="font-heading text-base font-bold text-foreground">
          FEFO Batch Selection Algorithm
        </h3>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Same medicine, 3 batches on your shelf. RxSync automatically picks the batch expiring soonest so old stock never rots.
        </p>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="fefo-pulse relative flex flex-1 flex-col items-center gap-1 rounded-xl border-2 border-primary bg-primary/10 p-3">
            <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
              Expiring Soonest
            </span>
            <span className="font-mono text-xs font-bold text-foreground">Batch A</span>
            <span className="font-mono text-[11px] text-primary font-bold">Exp 03/26</span>
          </div>

          <div className="flex flex-1 flex-col items-center gap-1 rounded-xl border border-border bg-muted/40 p-3 opacity-60">
            <span className="text-[10px] font-semibold text-transparent select-none">·</span>
            <span className="font-mono text-xs font-bold text-foreground">Batch B</span>
            <span className="font-mono text-[11px] text-muted-foreground">Exp 08/26</span>
          </div>

          <div className="flex flex-1 flex-col items-center gap-1 rounded-xl border border-border bg-muted/40 p-3 opacity-60">
            <span className="text-[10px] font-semibold text-transparent select-none">·</span>
            <span className="font-mono text-xs font-bold text-foreground">Batch C</span>
            <span className="font-mono text-[11px] text-muted-foreground">Exp 12/26</span>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          ✓ Zero expired medicine loss · Automated barcode batch linking.
        </p>
      </div>

      {/* Reverse GST Interactive Calculator Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm transition-all duration-300 hover:shadow-md hover:border-primary/40">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary uppercase">
            <Zap className="h-3 w-3" /> Live GST Math
          </span>
          <span className="font-mono text-xs text-muted-foreground">Inclusive MRP</span>
        </div>

        <h3 className="font-heading text-base font-bold text-foreground">
          Reverse GST Math Calculator
        </h3>

        <div className="flex flex-col gap-3 bg-secondary/30 p-3.5 rounded-xl border border-border/60">
          <div className="flex justify-between items-center text-xs font-bold">
            <span>Enter MRP (GST-Inclusive):</span>
            <div className="flex items-center gap-1">
              <span className="font-mono text-xs text-muted-foreground">₹</span>
              <input
                type="number"
                min={10}
                max={5000}
                value={mrp}
                onChange={(e) => setMrp(Number(e.target.value) || 0)}
                className="w-20 font-mono text-xs font-bold bg-card border border-border rounded px-2 py-1 text-right text-primary"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs font-bold">
            <span>GST Slab:</span>
            <div className="flex items-center gap-1">
              {[5, 18, 0].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setGstRate(rate)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-bold rounded-lg cursor-pointer transition-all ${
                    gstRate === rate
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-card border border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {rate}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <ArrowDown className="gst-arrow h-4 w-4 text-primary" />
          <div className="grid w-full grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-border bg-background p-2.5">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground font-bold">Taxable Base</p>
              <p className="font-mono text-xs font-bold text-foreground mt-0.5">₹{taxable.toFixed(2)}</p>
            </div>
            <div className="rounded-xl border border-border bg-background p-2.5">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground font-bold">CGST ({gstRate / 2}%)</p>
              <p className="font-mono text-xs font-bold text-foreground mt-0.5">₹{halfGst.toFixed(2)}</p>
            </div>
            <div className="rounded-xl border border-border bg-background p-2.5">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground font-bold">SGST ({gstRate / 2}%)</p>
              <p className="font-mono text-xs font-bold text-foreground mt-0.5">₹{halfGst.toFixed(2)}</p>
            </div>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          ✓ Accurate to the paisa on every line item · Ready for GSTR-1/3B export.
        </p>
      </div>
    </div>
  );
}
