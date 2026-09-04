"use client";

import { useState } from "react";
import { Calculator, Clock, TrendingUp, Sparkles, Rocket, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export function PharmacyCalculatorWidget() {
  const [dailyBills, setDailyBills] = useState<number>(120);
  const [avgBillValue, setAvgBillValue] = useState<number>(250);
  const [udhaarCustomers, setUdhaarCustomers] = useState<number>(80);

  // Math estimations based on real pharmacy operations:
  // Billing speed: Manual ~3 mins vs RxSync ~45 secs (saves 2.25 min per bill)
  const hoursSavedPerMonth = Math.round((dailyBills * 2.25 * 30) / 60);

  // Expired stock loss prevented by FEFO (~2% of inventory protected)
  const monthlyRevenue = dailyBills * avgBillValue * 30;
  const expiredStockSaved = Math.round(monthlyRevenue * 0.015);

  // Udhaar recovery boost via 1-click WhatsApp reminders (~15% faster recovery)
  const udhaarValueProtected = Math.round(udhaarCustomers * 850 * 0.12);

  const totalMonthlyBenefit = expiredStockSaved + udhaarValueProtected;

  return (
    <div className="w-full max-w-4xl mx-auto rounded-3xl border border-border bg-card p-5 sm:p-8 shadow-xl transition-all text-foreground">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-5 mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Calculator className="h-3.5 w-3.5" /> Interactive ROI Calculator
          </span>
          <h3 className="font-heading text-xl font-black text-foreground mt-1">
            Calculate Your Store&apos;s Time & Revenue Saved
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-3 py-1 rounded-full border border-primary/20">
            Smart Counter Math
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Sliders Control Panel */}
        <div className="lg:col-span-6 flex flex-col gap-6">
          {/* Slider 1: Daily Bills */}
          <div className="flex flex-col gap-2 bg-secondary/30 p-4 rounded-2xl border border-border/60">
            <div className="flex justify-between items-center text-xs font-bold">
              <span className="text-foreground">Daily Counter Bills:</span>
              <span className="font-mono text-sm text-primary font-black bg-card px-2.5 py-0.5 rounded-lg border border-border">
                {dailyBills} bills/day
              </span>
            </div>
            <input
              type="range"
              min={30}
              max={400}
              step={10}
              value={dailyBills}
              onChange={(e) => setDailyBills(Number(e.target.value))}
              className="w-full accent-primary h-2 bg-border rounded-lg cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>30 (Small store)</span>
              <span>400+ (Busy counter)</span>
            </div>
          </div>

          {/* Slider 2: Average Bill Amount */}
          <div className="flex flex-col gap-2 bg-secondary/30 p-4 rounded-2xl border border-border/60">
            <div className="flex justify-between items-center text-xs font-bold">
              <span className="text-foreground">Average Bill Amount (₹):</span>
              <span className="font-mono text-sm text-primary font-black bg-card px-2.5 py-0.5 rounded-lg border border-border">
                ₹{avgBillValue}
              </span>
            </div>
            <input
              type="range"
              min={100}
              max={1500}
              step={50}
              value={avgBillValue}
              onChange={(e) => setAvgBillValue(Number(e.target.value))}
              className="w-full accent-primary h-2 bg-border rounded-lg cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>₹100</span>
              <span>₹1,500+</span>
            </div>
          </div>

          {/* Slider 3: Udhaar Customers */}
          <div className="flex flex-col gap-2 bg-secondary/30 p-4 rounded-2xl border border-border/60">
            <div className="flex justify-between items-center text-xs font-bold">
              <span className="text-foreground">Regular Udhaar Customers:</span>
              <span className="font-mono text-sm text-primary font-black bg-card px-2.5 py-0.5 rounded-lg border border-border">
                {udhaarCustomers} accounts
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={250}
              step={5}
              value={udhaarCustomers}
              onChange={(e) => setUdhaarCustomers(Number(e.target.value))}
              className="w-full accent-primary h-2 bg-border rounded-lg cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>10</span>
              <span>250+</span>
            </div>
          </div>
        </div>

        {/* Results Showcase Panel */}
        <div className="lg:col-span-6 flex flex-col gap-4 rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-6 shadow-md">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary animate-pulse" />
            <h4 className="font-heading text-sm font-bold text-foreground uppercase tracking-wide">
              Estimated Monthly Savings
            </h4>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Stat 1: Time Saved */}
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 shadow-2xs">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" /> Time Saved
              </div>
              <span className="font-mono text-2xl font-black text-foreground">
                ~{hoursSavedPerMonth} hrs
              </span>
              <span className="text-[10px] text-muted-foreground">per month on counter & GST</span>
            </div>

            {/* Stat 2: Expired Stock Protected */}
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 shadow-2xs">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <TrendingUp className="h-3.5 w-3.5 text-primary" /> Stock Protected
              </div>
              <span className="font-mono text-2xl font-black text-primary">
                ₹{expiredStockSaved.toLocaleString("en-IN")}
              </span>
              <span className="text-[10px] text-muted-foreground">via FEFO batch picking</span>
            </div>
          </div>

          {/* Main Hero Result Card */}
          <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-primary/40 bg-card text-center shadow-xs">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Total Protected Value & Savings
            </span>
            <span className="font-mono text-3xl font-black text-primary mt-0.5">
              ₹{totalMonthlyBenefit.toLocaleString("en-IN")} <span className="text-xs text-muted-foreground font-normal">/ month</span>
            </span>
            <p className="text-[11px] text-muted-foreground mt-1">
              Combines FEFO zero-waste stock picking + 1-click WhatsApp Udhaar collection.
            </p>
          </div>

          <Button
            size="lg"
            render={<Link href="/signup" />}
            className="w-full gap-2 px-4 text-xs sm:text-sm font-extrabold shadow-md bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer animate-pulse-glow whitespace-nowrap overflow-hidden text-ellipsis"
          >
            <Rocket className="h-4 w-4 shrink-0" />
            <span>Start Free 14-Day Trial</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Button>
        </div>
      </div>
    </div>
  );
}
