"use client";

import { useState } from "react";
import { Pill, Search, Check, AlertCircle, Sparkles, ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface SaltSubstitute {
  salt: string;
  brand: string;
  manufacturer: string;
  price: number;
  stock: number;
  batch: string;
  exp: string;
}

const PRESET_SALTS = [
  {
    salt: "Paracetamol 650mg",
    items: [
      { salt: "Paracetamol 650mg", brand: "Dolo 650", manufacturer: "Micro Labs", price: 31.0, stock: 120, batch: "DOL2601", exp: "11/27" },
      { salt: "Paracetamol 650mg", brand: "Calpol 650", manufacturer: "GSK", price: 30.5, stock: 45, batch: "CAL2604", exp: "08/27" },
      { salt: "Paracetamol 650mg", brand: "Crocin 650", manufacturer: "GlaxoSmithKline", price: 32.0, stock: 90, batch: "CRO2602", exp: "12/27" },
    ],
  },
  {
    salt: "Amoxicillin 500mg + Clavulanic Acid 125mg",
    items: [
      { salt: "Amox 500 + Clav 125", brand: "Moxikind-CV 625", manufacturer: "Mankind", price: 175.0, stock: 30, batch: "MXK2509", exp: "05/26" },
      { salt: "Amox 500 + Clav 125", brand: "Augmentin 625 Duo", manufacturer: "GSK", price: 204.0, stock: 65, batch: "AUG2601", exp: "10/26" },
      { salt: "Amox 500 + Clav 125", brand: "Clavam 625", manufacturer: "Alkem", price: 182.0, stock: 40, batch: "CLM2603", exp: "09/26" },
    ],
  },
  {
    salt: "Pantoprazole 40mg",
    items: [
      { salt: "Pantoprazole 40mg", brand: "Pan 40", manufacturer: "Alkem", price: 54.0, stock: 150, batch: "PAN2607", exp: "01/28" },
      { salt: "Pantoprazole 40mg", brand: "Pantocid 40", manufacturer: "Sun Pharma", price: 58.0, stock: 80, batch: "PNT2602", exp: "04/27" },
      { salt: "Pantoprazole 40mg", brand: "Pantodac 40", manufacturer: "Zydus", price: 52.0, stock: 60, batch: "PND2605", exp: "07/27" },
    ],
  },
];

export function SaltFinderDemoWidget() {
  const [selectedSaltIndex, setSelectedSaltIndex] = useState<number>(0);
  const activeSaltGroup = PRESET_SALTS[selectedSaltIndex];

  return (
    <div className="w-full max-w-4xl mx-auto rounded-3xl border border-border bg-card p-5 sm:p-7 shadow-[0_20px_50px_-16px_rgba(51,41,28,0.22)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-4 mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Pill className="h-3.5 w-3.5" /> India Counter Feature
          </span>
          <h3 className="font-heading text-xl font-black text-foreground mt-1">
            Salt Substitute Finder Simulator
          </h3>
        </div>
        <span className="text-xs text-muted-foreground bg-secondary px-3 py-1 rounded-full border border-border">
          F4 Keyboard Shortcut
        </span>
      </div>

      <div className="flex flex-col gap-6">
        {/* Preset Salt Chips */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5 text-primary" /> Select Active Salt Composition to Search:
          </label>
          <div className="flex flex-wrap gap-2">
            {PRESET_SALTS.map((group, idx) => {
              const isActive = selectedSaltIndex === idx;
              return (
                <button
                  key={group.salt}
                  type="button"
                  onClick={() => setSelectedSaltIndex(idx)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-xs scale-[1.02]"
                      : "bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border"
                  }`}
                >
                  <Pill className="h-3.5 w-3.5" />
                  <span>{group.salt}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Table View */}
        <div className="flex flex-col gap-3 rounded-2xl border border-border bg-secondary/20 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Available Stockists Substitutes ({activeSaltGroup.items.length} brands on shelf):
            </span>
            <span className="text-[11px] text-muted-foreground font-mono">
              Matching composition: {activeSaltGroup.salt}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {activeSaltGroup.items.map((item, i) => (
              <div
                key={item.brand}
                className="flex flex-col justify-between gap-2 p-3.5 rounded-xl border border-border bg-card shadow-2xs hover:border-primary/50 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-heading text-sm font-bold text-foreground">{item.brand}</span>
                    <span className="font-mono text-xs font-black text-primary">₹{item.price.toFixed(2)}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground">{item.manufacturer}</p>
                </div>

                <div className="pt-2 border-t border-dashed border-border/60 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-muted-foreground">
                    Batch {item.batch} · Exp {item.exp}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-success">
                    <Check className="h-3 w-3" /> {item.stock} in stock
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Counter Efficiency Note */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 rounded-2xl border border-primary/20 bg-primary/5">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-5 w-5 text-primary shrink-0" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground font-bold">Never lose a customer sale to stock-outs:</strong> When a brand is out of stock, tap F4 to see matching substitutes on your shelf instantly.
            </p>
          </div>
          <Button
            size="sm"
            render={<Link href="/signup" />}
            className="shrink-0 gap-1.5 font-bold shadow-xs bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer"
          >
            Try Salt Finder in Trial
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
