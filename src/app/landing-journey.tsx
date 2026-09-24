"use client";

import { useState, useEffect } from "react";
import { 
  Rocket, 
  Store, 
  PackagePlus, 
  ScanBarcode, 
  LineChart, 
  Check, 
  ArrowRight, 
  ChevronLeft, 
  ChevronRight,
  Sparkles,
  CheckCircle2,
  Play,
  Pause,
  Upload,
  RefreshCw,
  FileSpreadsheet,
  QrCode,
  Zap,
  Building2,
  Receipt
} from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

const STEPS = [
  {
    id: "01",
    label: "Account Setup",
    badge: "No Card Needed",
    title: "1. Create Your Store Account",
    desc: "Sign up with email or Google, no credit card required. Your 14-day free trial starts right away.",
    icon: Rocket,
  },
  {
    id: "02",
    label: "Store & GSTIN",
    badge: "GSTIN & Invoice",
    title: "2. Configure Store & GST Details",
    desc: "Add your GSTIN, address and phone, and set your invoice title, footer and bank details.",
    icon: Store,
  },
  {
    id: "03",
    label: "Excel Stock",
    badge: "Excel Import",
    title: "3. Import Your Medicines",
    desc: "Upload your existing Excel inventory with opening stock, batch and expiry, or add medicines one by one.",
    icon: PackagePlus,
  },
  {
    id: "04",
    label: "Counter Billing",
    badge: "FEFO Scanner",
    title: "4. Fast Counter POS & FEFO",
    desc: "Scan barcodes, auto-calculate GST reverse math, and auto-select the earliest-expiring batch.",
    icon: ScanBarcode,
  },
  {
    id: "05",
    label: "GSTR Exports",
    badge: "CSV & JSON",
    title: "5. GSTR-1 & 3B Exports",
    desc: "Track daily collections and download GSTR-1 (JSON or CSV) and GSTR-3B (CSV) files for your CA.",
    icon: LineChart,
  },
];

export function LandingJourney() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Step 1 State
  const [storeName, setStoreName] = useState("Sharma Medical Store");

  // Step 2 State
  const [gstinInput, setGstinInput] = useState("");

  // Step 3 State
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);

  // Step 4 State
  const [isScanning, setIsScanning] = useState(false);
  const [posBillItems, setPosBillItems] = useState([
    { id: 1, name: "Augmentin 625mg Tab", batch: "AUG-992", expiry: "11/26", qty: 1, price: 201.60, gst: 21.60 },
    { id: 2, name: "Dolo 650mg Tab", batch: "DOL-401", expiry: "08/27", qty: 2, price: 61.80, gst: 6.62 }
  ]);

  // Step 5 State
  const [isReportReady, setIsReportReady] = useState(true);

  // Auto-play timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isPlaying) {
      interval = setInterval(() => {
        setActiveIdx((prev) => (prev + 1) % STEPS.length);
      }, 4000);
    }
    return () => clearInterval(interval);
  }, [isPlaying]);

  // Trigger Excel Import Simulation
  const triggerExcelImport = () => {
    setIsImporting(true);
    setImportProgress(0);
    let curr = 0;
    const timer = setInterval(() => {
      curr += 25;
      setImportProgress(curr);
      if (curr >= 100) {
        clearInterval(timer);
        setIsImporting(false);
      }
    }, 200);
  };

  // Trigger Barcode Scanner Simulation
  const triggerBarcodeScan = () => {
    setIsScanning(true);
    setTimeout(() => {
      setIsScanning(false);
      const newItems = [
        ...posBillItems,
        { id: Date.now(), name: "Pan 40mg Tab", batch: "PAN-118", expiry: "03/27", qty: 1, price: 155.00, gst: 16.60 }
      ];
      setPosBillItems(newItems);
    }, 400);
  };

  const currentStep = STEPS[activeIdx];
  const Icon = currentStep.icon;

  const totalBillAmount = posBillItems.reduce((acc, item) => acc + item.price, 0);

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-6">
      {/* Header Controls & Auto-Play Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold text-muted-foreground uppercase tracking-widest">
            Interactive Onboarding Simulator
          </span>
          <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsPlaying(!isPlaying)}
          className="gap-2 text-xs font-semibold cursor-pointer border-primary/30 text-primary hover:bg-primary/10"
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" /> Pause Auto-Play
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" /> Auto-Play 5-Step Demo
            </>
          )}
        </Button>
      </div>

      {/* Top 5-Step Connected Timeline Bar */}
      <div className="rounded-2xl border border-border bg-card p-2 shadow-md">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {STEPS.map((s, idx) => {
            const StepIcon = s.icon;
            const isActive = idx === activeIdx;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setIsPlaying(false);
                  setActiveIdx(idx);
                }}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer relative overflow-hidden ${
                  isActive
                    ? "bg-primary text-primary-foreground font-bold shadow-md"
                    : "hover:bg-secondary text-muted-foreground hover:text-foreground font-medium"
                }`}
              >
                {isActive && isPlaying && (
                  <div className="absolute bottom-0 left-0 top-0 bg-primary-foreground/20 transition-all duration-4000 w-full animate-pulse" />
                )}
                <div
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-mono font-bold ${
                    isActive
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {s.id}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs truncate leading-tight">{s.label}</span>
                  <span
                    className={`text-[9px] truncate font-semibold ${
                      isActive ? "text-primary-foreground/90" : "text-primary"
                    }`}
                  >
                    {s.badge}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Master Simulator Screen */}
      <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xl relative overflow-hidden text-foreground">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Side: Step Context & Controls */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-0.5 text-[10px] font-bold text-primary uppercase tracking-wider">
                <Icon className="h-3.5 w-3.5" />
                Step {currentStep.id} of 05 • {currentStep.badge}
              </span>
            </div>

            <h3 className="font-heading text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {currentStep.title}
            </h3>

            <p className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
              {currentStep.desc}
            </p>

            {/* Interactive Inputs depending on step */}
            <div className="mt-2 rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col gap-3">
              <span className="text-[11px] font-bold text-primary uppercase tracking-wider flex items-center gap-1">
                <Zap className="h-3.5 w-3.5" /> Try Live Sandbox Controls Below
              </span>

              {activeIdx === 0 && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-foreground">Type Pharmacy Name:</label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                    placeholder="Enter your store name..."
                  />
                  <span className="text-[10px] text-muted-foreground">Updates the right store badge live!</span>
                </div>
              )}

              {activeIdx === 1 && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-foreground">GSTIN Number:</label>
                    <input
                      type="text"
                      value={gstinInput}
                      onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
                      maxLength={15}
                      placeholder="15-character GSTIN"
                      className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              )}

              {activeIdx === 2 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs text-foreground font-medium">
                    Import Excel list of medicines with Batch & Expiry:
                  </span>
                  <Button
                    size="sm"
                    onClick={triggerExcelImport}
                    disabled={isImporting}
                    className="gap-2 font-bold bg-primary text-primary-foreground text-xs cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {isImporting ? `Importing... (${importProgress}%)` : "Simulate Excel Stock Upload"}
                  </Button>
                </div>
              )}

              {activeIdx === 3 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs text-foreground font-medium">
                    Try the barcode scanner with a sample item:
                  </span>
                  <Button
                    size="sm"
                    onClick={triggerBarcodeScan}
                    disabled={isScanning}
                    className="gap-2 font-bold bg-primary text-primary-foreground text-xs cursor-pointer"
                  >
                    <ScanBarcode className="h-3.5 w-3.5" />
                    {isScanning ? "Scanning Barcode..." : "Scan Medicine Barcode (+ Pan 40mg)"}
                  </Button>
                </div>
              )}

              {activeIdx === 4 && (
                <div className="flex flex-col gap-2">
                  <span className="text-xs text-foreground font-medium">
                    See which GST export files are available for your CA:
                  </span>
                  <Button
                    size="sm"
                    onClick={() => setIsReportReady(true)}
                    className="gap-2 font-bold bg-primary text-primary-foreground text-xs cursor-pointer"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Show GST Export Files
                  </Button>
                </div>
              )}
            </div>

            {/* Stepper Navigation Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-border/60 mt-2">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsPlaying(false);
                    setActiveIdx((prev) => (prev - 1 + STEPS.length) % STEPS.length);
                  }}
                  className="gap-1 text-xs cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsPlaying(false);
                    setActiveIdx((prev) => (prev + 1) % STEPS.length);
                  }}
                  className="gap-1 text-xs cursor-pointer"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              {activeIdx === STEPS.length - 1 ? (
                <Button
                  size="sm"
                  render={<Link href="/signup" />}
                  className="gap-1.5 font-bold bg-primary text-primary-foreground text-xs shadow-xs"
                >
                  <Rocket className="h-3.5 w-3.5" /> Start Free Trial Now
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    setIsPlaying(false);
                    setActiveIdx((prev) => (prev + 1) % STEPS.length);
                  }}
                  className="gap-1.5 font-bold bg-primary text-primary-foreground text-xs cursor-pointer"
                >
                  Step {STEPS[(activeIdx + 1) % STEPS.length].id} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>

          {/* Right Side: Dynamic Interactive Canvas */}
          <div className="lg:col-span-6 w-full">
            <div className="rounded-2xl border border-border/80 bg-card p-3.5 sm:p-5 shadow-sm flex flex-col gap-3 sm:gap-4 min-h-[300px] sm:min-h-[340px]">
              {/* Canvas Header Bar */}
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-heading text-xs font-bold text-foreground uppercase tracking-wider">
                    RxSync Live Sandbox
                  </span>
                </div>
                <span className="font-mono text-[10px] font-bold text-muted-foreground bg-secondary/80 border border-border/60 px-2 py-0.5 rounded-md">
                  Step {currentStep.id} Live Output
                </span>
              </div>

              {/* Step 1 Dynamic Output */}
              {activeIdx === 0 && (
                <div className="flex flex-col gap-3 my-auto">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 sm:p-4 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold shadow-xs">
                        <Building2 className="h-4 w-4 sm:h-5 sm:w-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-heading text-xs sm:text-sm font-bold text-foreground truncate">{storeName}</h4>
                        <p className="font-mono text-[10px] sm:text-[11px] text-muted-foreground truncate">14-day free trial</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30 flex items-center gap-1">
                      <Check className="h-3 w-3" /> Trial
                    </span>
                  </div>
                  <div className="rounded-xl border border-border bg-secondary/30 p-3.5 sm:p-4 flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" /> Store account created
                    </span>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Your store starts empty. Add medicines one by one or import them from Excel; GST is calculated at the 0%, 5% or 18% slab you choose for each medicine.
                    </p>
                  </div>
                </div>
              )}

              {/* Step 2 Dynamic Output */}
              {activeIdx === 1 && (
                <div className="flex flex-col gap-3 my-auto">
                  <div className="rounded-xl border border-border bg-secondary/30 p-3.5 sm:p-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between border-b border-border/50 pb-2">
                      <span className="font-heading text-xs font-bold text-foreground">Print Invoice Header Preview</span>
                    </div>
                    <p className="font-heading text-xs sm:text-sm font-bold text-foreground truncate">{storeName}</p>
                    <div className="text-[11px] font-mono text-muted-foreground pt-1">
                      <div className="truncate">GSTIN: <span className="font-semibold text-foreground">{gstinInput || "-"}</span></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 3 Dynamic Output */}
              {activeIdx === 2 && (
                <div className="flex flex-col gap-3 my-auto">
                  <div className="rounded-xl border border-border bg-secondary/30 p-3.5 sm:p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground">Excel import (illustration)</span>
                      <span className="font-mono text-xs font-bold text-primary">{importProgress}%</span>
                    </div>

                    <div className="w-full bg-secondary rounded-full h-2 overflow-hidden border border-border/40">
                      <div className="bg-primary h-2 rounded-full transition-all duration-300" style={{ width: `${importProgress}%` }} />
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      In the app, columns such as medicine name, opening stock, cost, batch and expiry are matched to product fields when you upload your own file.
                    </p>
                  </div>
                </div>
              )}

              {/* Step 4 Dynamic Output */}
              {activeIdx === 3 && (
                <div className="flex flex-col gap-2 my-auto">
                  <div className={`rounded-xl border border-border bg-secondary/30 p-3 sm:p-4 flex flex-col gap-2 transition-all ${isScanning ? "ring-2 ring-primary/50 shadow-md" : ""}`}>
                    <div className="flex items-center justify-between border-b border-border/60 pb-2">
                      <span className="font-heading text-xs font-bold text-foreground">POS Bill Counter (sample data)</span>
                      <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-500/20">
                        FEFO Active
                      </span>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {posBillItems.map((item) => (
                        <div key={item.id} className="flex items-center justify-between text-xs py-1 border-b border-border/40 last:border-none">
                          <div className="min-w-0 pr-2">
                            <span className="font-semibold text-foreground block truncate">{item.name}</span>
                            <span className="font-mono text-[9px] text-muted-foreground block truncate">Batch #{item.batch} • Exp {item.expiry}</span>
                          </div>
                          <span className="font-mono font-bold text-foreground shrink-0">₹{item.price.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between border-t border-border pt-2 text-xs font-bold">
                      <span className="text-foreground">Total Bill (Inc. GST):</span>
                      <span className="font-mono text-sm text-primary">₹{totalBillAmount.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 5 Dynamic Output */}
              {activeIdx === 4 && (
                <div className="flex flex-col gap-3 my-auto">
                  <div className="rounded-xl border border-border bg-secondary/30 p-3.5 sm:p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 text-primary" />
                        <span className="font-heading text-xs font-bold text-foreground">GST export files</span>
                      </div>
                    </div>

                    <ul className="flex flex-col gap-1 text-xs bg-background p-3 rounded-lg border border-border/60 text-foreground">
                      <li>GSTR-1 as a JSON file</li>
                      <li>GSTR-1 B2B and B2C as CSV</li>
                      <li>HSN summary as CSV</li>
                      <li>GSTR-3B summary as CSV</li>
                      <li>Document issue summary as CSV</li>
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


