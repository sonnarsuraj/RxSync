"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, ScanBarcode, Sparkles, ShieldCheck, Zap, MessageCircle, FileSpreadsheet, PackageSearch } from "lucide-react";
import { CounterSimulator } from "./counter-simulator";

const BANNERS = [
  {
    id: "pos",
    title: "1-Tap Barcode POS Billing",
    desc: "Scan barcodes in 0.2s with instant FEFO batch selection at your counter.",
    src: "/images/hero-widescreen-female-pharmacist.jpg",
    tag: "Counter POS",
    icon: Zap,
  },
  {
    id: "inventory",
    title: "Smart FEFO Inventory & Expiry Control",
    desc: "Track batches and expiry dates so near-expiry stock is easier to spot.",
    src: "/images/pharmacist-inventory-smart.jpg",
    tag: "Stock Control",
    icon: PackageSearch,
  },
  {
    id: "udhaar",
    title: "WhatsApp Udhaar Ledger Reminders",
    desc: "Send automated payment links & digital receipts via WhatsApp in 1 click.",
    src: "/images/pharmacist-udhaar-whatsapp.jpg",
    tag: "WhatsApp Udhaar",
    icon: MessageCircle,
  },
  {
    id: "experience",
    title: "Lightning-Fast Customer Experience",
    desc: "Cut checkout queue times by 60% with instant printed tax invoices.",
    src: "/images/pharmacy-customer-experience.jpg",
    tag: "Speed & Service",
    icon: ShieldCheck,
  },
  {
    id: "reports",
    title: "CA-Ready GSTR-1 & 3B Reports",
    desc: "Export GSTR-ready sales & tax summaries instantly for your CA.",
    src: "/images/saas-platform-hero-banner.jpg",
    tag: "GSTR Reports",
    icon: FileSpreadsheet,
  },
];

export function HeroShowcase() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [showSimulator, setShowSimulator] = useState(false);

  useEffect(() => {
    if (!isAutoPlaying || showSimulator) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % BANNERS.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [isAutoPlaying, showSimulator]);

  const currentBanner = BANNERS[currentIndex];
  const Icon = currentBanner.icon;

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-4">
      {/* Top Banner Control & Simulator Switcher */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-primary/20 bg-card/80 p-1.5 backdrop-blur-md shadow-xs">
        {/* Banner Tabs */}
        <div className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
          {BANNERS.map((banner, idx) => (
            <button
              key={banner.id}
              type="button"
              onClick={() => {
                setCurrentIndex(idx);
                setShowSimulator(false);
                setIsAutoPlaying(false);
              }}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                !showSimulator && currentIndex === idx
                  ? "bg-[#14532d] text-white shadow-xs font-extrabold"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
              }`}
            >
              <span className="text-[10px] opacity-70">0{idx + 1}.</span>
              <span>{banner.tag}</span>
            </button>
          ))}
        </div>

        {/* Live Simulator Toggle */}
        <button
          type="button"
          onClick={() => setShowSimulator(!showSimulator)}
          className={`shrink-0 flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer border ${
            showSimulator
              ? "bg-[#14532d] text-white border-primary"
              : "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20"
          }`}
        >
          <ScanBarcode className="h-3.5 w-3.5" />
          <span>{showSimulator ? "Back to Banners" : "Try Live Scanner"}</span>
        </button>
      </div>

      {/* Main Full-Width Display Frame */}
      <div className="relative rounded-3xl border border-primary/20 bg-card/90 p-4 shadow-xl backdrop-blur-xl overflow-hidden min-h-[420px] flex flex-col justify-between transition-all duration-300">
        
        {!showSimulator ? (
          /* ================= FULL-WIDTH 5-BANNER SHOWCASE (PURE IMAGE, ZERO OVERLAYS) ================= */
          <div className="flex flex-col gap-3 w-full">
            {/* Full-Width Image Container */}
            <div className="relative w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden shadow-md border border-border/60 group">
              <Image
                src={currentBanner.src}
                alt={currentBanner.title}
                fill
                className="object-cover object-center transition-all duration-700"
                priority
              />

              {/* Slider Navigation Chevron Controls */}
              <button
                type="button"
                onClick={() => {
                  setCurrentIndex((prev) => (prev === 0 ? BANNERS.length - 1 : prev - 1));
                  setIsAutoPlaying(false);
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer hover:bg-black/70"
                aria-label="Previous banner"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setCurrentIndex((prev) => (prev + 1) % BANNERS.length);
                  setIsAutoPlaying(false);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white backdrop-blur-md opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer hover:bg-black/70"
                aria-label="Next banner"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {/* Clean Sub-Caption Bar (OUTSIDE & BELOW Image) */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 px-1 pt-1 border-t border-border/40">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex flex-col text-left">
                  <span className="text-xs font-bold text-foreground">{currentBanner.title}</span>
                  <span className="text-[11px] text-muted-foreground">{currentBanner.desc}</span>
                </div>
              </div>

              {/* Progress Indicator Dots */}
              <div className="flex items-center gap-1.5 self-center sm:self-auto">
                {BANNERS.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setIsAutoPlaying(false);
                    }}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      currentIndex === idx ? "w-6 bg-primary" : "w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50"
                    }`}
                    aria-label={`Go to slide ${idx + 1}`}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ================= LIVE INTERACTIVE SCANNER POS TERMINAL ================= */
          <div className="flex flex-col items-center justify-center p-3 w-full">
            <div className="mb-4 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Live Interactive Counter POS
              </span>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Tap the button inside the ticket below to simulate scanning barcodes live:
              </p>
            </div>

            <div className="w-full flex justify-center">
              <CounterSimulator />
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
