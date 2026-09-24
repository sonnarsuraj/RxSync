"use client";

import { useState } from "react";
import {
  PackageSearch,
  Wallet,
  Pill,
  FileSpreadsheet,
  ClipboardCheck,
  Check,
  ArrowRight,
  MessageCircle,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

const TABS = [
  {
    id: "fefo",
    label: "FEFO & Expiry",
    icon: PackageSearch,
    badge: "Expiry Alerts",
    title: "Earliest-Expiring Batches Are Picked First",
    description:
      "When a medicine has multiple batches on your shelf, RxSync selects the batch expiring soonest by default, so old stock is less likely to expire unnoticed. You can still pick a different batch at the counter.",
    points: [
      "Auto-picks the soonest-to-expire batch on barcode scan",
      "Low stock & 30-day expiry warnings on dashboard",
      "Bulk import whole medicine list from Excel",
    ],
    demoType: "fefo",
  },
  {
    id: "udhaar",
    label: "Udhaar & WhatsApp",
    icon: Wallet,
    badge: "Udhaar Ledger",
    title: "Customer Credit Without Notebook Confusion",
    description:
      "Keep digital running ledgers for regular customers and see each customer's balance on their page. Send a payment reminder with the amount due on WhatsApp.",
    points: [
      "Search a customer to see their balance",
      "WhatsApp payment reminder from the customer's page",
      "Printed जमा पावती (Receipt Vouchers) for payments",
    ],
    demoType: "udhaar",
  },
  {
    id: "salt",
    label: "Salt Substitute (F4)",
    icon: Pill,
    badge: "Salt Search",
    title: "Find Same-Composition Medicines Instantly",
    description:
      "Customer asks for a brand that's out of stock? Press F4 or search by chemical salt name to see every matching alternative currently sitting on your own store shelves.",
    points: [
      "Instant F4 shortcut at the billing counter",
      "Matches on active chemical salt composition",
      "Shows live stock quantity & price comparison",
    ],
    demoType: "salt",
  },
  {
    id: "gst",
    label: "GST & GSTR-1/3B",
    icon: FileSpreadsheet,
    badge: "GST Exports",
    title: "Reverse GST Calculation & GSTR Exports",
    description:
      "MRP printed on strips already includes GST. RxSync calculates taxable value, CGST, and SGST backward on every line item. Download GSTR-1 (JSON, or B2C and HSN as CSV) and a GSTR-3B summary (CSV) to hand to your CA. RxSync does not file returns for you.",
    points: [
      "Reverse GST math from inclusive MRP",
      "Your store's GSTIN is format-checked when you save it",
      "GSTR-1 (JSON or CSV) and GSTR-3B (CSV) downloads",
    ],
    demoType: "gst",
  },
  {
    id: "schedule_h",
    label: "Schedule H / H1",
    icon: ClipboardCheck,
    badge: "Printable Register",
    title: "Prescription Drug Register & Doctor Capture",
    description:
      "Record the prescribing doctor's name and registration number on Schedule H / H1 sales, and print your Schedule H & H1 register from Reports instead of keeping a separate paper diary.",
    points: [
      "Doctor name & registration number on invoice",
      "Schedule H & H1 sales tagged automatically",
      "Printable Schedule H & H1 register from Reports",
    ],
    demoType: "schedule_h",
  },
];

export function TabbedFeaturesWidget() {
  const [activeTabId, setActiveTabId] = useState<string>("fefo");
  const activeTab = TABS.find((t) => t.id === activeTabId) || TABS[0];

  return (
    <div className="w-full max-w-5xl mx-auto rounded-3xl border border-border bg-card p-4 sm:p-8 shadow-xl text-foreground">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-4 sm:pb-5 mb-5 sm:mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5" /> Logical Feature Breakdown
          </span>
          <h3 className="font-heading text-lg sm:text-xl font-black text-foreground mt-1">
            Explore RxSync Counter Capabilities
          </h3>
        </div>
        <span className="text-xs text-muted-foreground bg-secondary px-3 py-1 rounded-full border border-border self-start sm:self-auto font-medium">
          Swipe/Click tabs to test
        </span>
      </div>

      {/* Tabs Row (Horizontally scrollable on mobile) */}
      <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 mb-6 sm:mb-8 border-b border-border/80 pb-3 -mx-4 px-4 sm:mx-0 sm:px-0">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTabId;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTabId(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap active:scale-95 ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-md scale-[1.02]"
                  : "bg-secondary text-muted-foreground hover:bg-accent hover:text-foreground border border-border"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Active Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
        {/* Left Column: Copy & Bullet Points */}
        <div className="lg:col-span-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary border border-primary/20">
              {activeTab.badge}
            </span>
          </div>

          <h4 className="font-heading text-xl sm:text-2xl font-black text-foreground leading-tight">
            {activeTab.title}
          </h4>

          <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
            {activeTab.description}
          </p>

          <div className="flex flex-col gap-2.5 my-1 sm:my-2">
            {activeTab.points.map((pt) => (
              <div key={pt} className="flex items-start gap-2.5 text-xs text-foreground font-semibold">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary mt-0.5">
                  <Check className="h-3 w-3 font-bold text-primary" />
                </div>
                <span>{pt}</span>
              </div>
            ))}
          </div>

          <div className="pt-2">
            <Button
              size="lg"
              render={<Link href="/signup" />}
              className="w-full sm:w-auto gap-2 font-extrabold shadow-md bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer animate-pulse-glow whitespace-nowrap overflow-hidden text-ellipsis text-xs sm:text-sm px-5 py-3"
            >
              <Zap className="h-4 w-4 text-accent shrink-0" />
              <span>Try {activeTab.label} in Free Trial</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Button>
          </div>
        </div>

        {/* Right Column: Visual Interactive Graphic */}
        <div className="lg:col-span-6 flex flex-col gap-3 rounded-2xl border border-border bg-secondary/30 p-4 sm:p-6 shadow-xs">
          {activeTab.demoType === "fefo" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-foreground">Paracetamol 650mg Batches:</span>
                <span className="text-primary font-mono text-[11px]">Auto-Picked: Batch A</span>
              </div>

              <div className="flex flex-col gap-2">
                <div className="fefo-pulse flex items-center justify-between p-3 rounded-xl border-2 border-primary bg-primary/10 text-xs">
                  <div className="flex flex-col">
                    <span className="font-bold text-foreground">Batch A (Exp 03/26) — 45 units</span>
                    <span className="text-[10px] text-primary font-semibold">Expiring in 6 months</span>
                  </div>
                  <span className="bg-primary text-primary-foreground px-2 py-0.5 rounded-md font-bold text-[10px] shrink-0 ml-2">
                    Selected (FEFO)
                  </span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-card text-xs opacity-60">
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">Batch B (Exp 08/26) — 120 units</span>
                    <span className="text-[10px] text-muted-foreground">Expiring in 11 months</span>
                  </div>
                  <span className="text-muted-foreground text-[10px]">Skipped</span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-card text-xs opacity-60">
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">Batch C (Exp 12/26) — 200 units</span>
                    <span className="text-[10px] text-muted-foreground">Expiring in 15 months</span>
                  </div>
                  <span className="text-muted-foreground text-[10px]">Skipped</span>
                </div>
              </div>
            </div>
          )}

          {activeTab.demoType === "udhaar" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-foreground">Customer Ledger Preview:</span>
                <span className="text-primary font-mono text-[11px]">WhatsApp 1-Tap</span>
              </div>

              <div className="p-3.5 sm:p-4 rounded-xl border border-border bg-card flex flex-col gap-2.5 text-xs">
                <div className="flex justify-between items-center border-b border-dashed border-border pb-2">
                  <span className="font-bold text-foreground">Ramesh Sharma (Regular)</span>
                  <span className="font-mono font-black text-destructive">Due: ₹450.00</span>
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>Last Bill: #INV-0831 (₹320.00)</span>
                  <span>Days Unpaid: 14 Days</span>
                </div>

                <button
                  type="button"
                  className="flex items-center justify-center gap-2 mt-1 py-2.5 px-3 rounded-xl bg-success text-success-foreground font-bold text-xs shadow-xs cursor-pointer hover:bg-success/90 active:scale-95 transition-all"
                >
                  <MessageCircle className="h-4 w-4" /> Send WhatsApp Reminder
                </button>
              </div>
            </div>
          )}

          {activeTab.demoType === "salt" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-foreground">F4 Salt Substitute Search:</span>
                <span className="text-primary font-mono text-[11px]">Salt: Paracetamol 650mg</span>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center p-3 rounded-xl border border-primary/40 bg-card text-xs">
                  <div>
                    <p className="font-bold text-foreground">Dolo 650 <span className="text-muted-foreground">(Micro Labs)</span></p>
                    <p className="text-[10px] text-muted-foreground">Batch DOL2601 · Exp 11/27</p>
                  </div>
                  <span className="font-mono font-bold text-primary">₹31.00 (120 in stock)</span>
                </div>
                <div className="flex justify-between items-center p-3 rounded-xl border border-border bg-card text-xs">
                  <div>
                    <p className="font-bold text-foreground">Calpol 650 <span className="text-muted-foreground">(GSK)</span></p>
                    <p className="text-[10px] text-muted-foreground">Batch CAL2604 · Exp 08/27</p>
                  </div>
                  <span className="font-mono font-bold text-foreground">₹30.50 (45 in stock)</span>
                </div>
              </div>
            </div>
          )}

          {activeTab.demoType === "gst" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-foreground">Reverse GST Breakdown (5%):</span>
                <span className="text-primary font-mono text-[11px]">MRP: ₹100.00</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2.5 sm:p-3 rounded-xl border border-border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">Taxable Base</p>
                  <p className="font-mono font-bold text-foreground mt-0.5">₹95.24</p>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl border border-border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">CGST (2.5%)</p>
                  <p className="font-mono font-bold text-foreground mt-0.5">₹2.38</p>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl border border-border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase font-bold">SGST (2.5%)</p>
                  <p className="font-mono font-bold text-foreground mt-0.5">₹2.38</p>
                </div>
              </div>
            </div>
          )}

          {activeTab.demoType === "schedule_h" && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-foreground">Schedule H Prescription Log:</span>
                <span className="text-primary font-mono text-[11px]">Statutory Register</span>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-card flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between font-bold">
                  <span className="text-foreground">Doctor: Dr. A. K. Sharma</span>
                  <span className="font-mono text-primary text-[11px]">Reg: MCI-48291</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Patient: Suresh Kumar · Rx Ref: #RX-9402
                </p>
                <div className="pt-2 border-t border-dashed border-border flex justify-between text-[10px] text-muted-foreground font-mono">
                  <span>Medicine: Amoxicillin 500mg</span>
                  <span className="text-success font-bold">Logged to Register</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
