"use client";

import { useState } from "react";
import { ScanBarcode, Sparkles, Check, RefreshCw } from "lucide-react";

interface Item {
  id: string;
  name: string;
  qty: number;
  price: number;
  batch: string;
  exp: string;
}

const PRESET_MEDS = [
  { id: "1", name: "Paracetamol 650mg", price: 24.0, batch: "PCT2601", exp: "12/27" },
  { id: "2", name: "Amoxicillin 500mg", price: 42.0, batch: "AMX2504", exp: "06/26" },
  { id: "3", name: "Pantoprazole 40mg", price: 35.0, batch: "PNT2609", exp: "09/27" },
];

export function CounterSimulator() {
  const [items, setItems] = useState<Item[]>([
    { id: "1", name: "Paracetamol 650mg", qty: 2, price: 24.0, batch: "PCT2601", exp: "12/27" },
    { id: "2", name: "Amoxicillin 500mg", qty: 1, price: 42.0, batch: "AMX2504", exp: "06/26" },
  ]);

  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const handleSimulateScan = () => {
    setIsScanning(true);
    const nextItem = PRESET_MEDS[items.length % PRESET_MEDS.length];
    const existingIndex = items.findIndex((i) => i.id === nextItem.id);

    setTimeout(() => {
      if (existingIndex >= 0) {
        const updated = [...items];
        updated[existingIndex].qty += 1;
        setItems(updated);
      } else {
        setItems([...items, { ...nextItem, qty: 1 }]);
      }
      setLastScanned(nextItem.name);
      setIsScanning(false);
      setTimeout(() => setLastScanned(null), 1500);
    }, 300);
  };

  const handleReset = () => {
    setItems([
      { id: "1", name: "Paracetamol 650mg", qty: 2, price: 24.0, batch: "PCT2601", exp: "12/27" },
    ]);
  };

  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const gstAmount = subtotal * (5 / 105); // Reverse GST 5%
  const taxable = subtotal - gstAmount;

  return (
    <div className="receipt-card-feed relative overflow-hidden w-full max-w-[320px] shrink-0 rounded-2xl border border-border bg-card p-5 shadow-[0_16px_40px_-16px_rgba(51,41,28,0.28)] transition-all duration-300 hover:shadow-[0_20px_50px_-16px_rgba(51,41,28,0.38)] sm:max-w-[340px]">
      {/* Scanning Laser Beam Line */}
      {isScanning && (
        <div className="absolute inset-x-0 h-1 bg-red-500 shadow-[0_0_12px_#ef4444] animate-bounce z-20 top-1/2" />
      )}

      <div className="flex items-center justify-between border-b border-dashed border-border pb-3">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
          <span className="font-heading text-xs font-bold text-foreground">LIVE COUNTER POS</span>
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">#INV-0842</span>
      </div>

      {/* Simulator Action Button */}
      <div className="my-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleSimulateScan}
          disabled={isScanning}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground shadow-xs transition-transform active:scale-95 cursor-pointer hover:bg-primary/90 disabled:opacity-70"
        >
          <ScanBarcode className={`h-3.5 w-3.5 ${isScanning ? "animate-spin" : ""}`} />
          <span>{lastScanned ? `Added ${lastScanned.split(" ")[0]}!` : "Tap to Scan Medicine"}</span>
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="rounded-xl border border-border p-2 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
          title="Reset counter"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-col gap-2 py-2 min-h-[110px]">
        {items.map((item) => (
          <div
            key={item.id}
            className="receipt-line flex flex-col gap-0.5 rounded-lg border border-border/40 bg-secondary/20 p-2 transition-all"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                {item.name} <span className="text-muted-foreground">×{item.qty}</span>
              </span>
              <span className="font-mono text-xs font-bold text-foreground">
                ₹{(item.price * item.qty).toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] text-muted-foreground">
                Batch {item.batch} · Exp {item.exp}
              </p>
              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-primary">
                <Check className="h-2.5 w-2.5" /> FEFO Picked
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1 border-t border-dashed border-border pt-3">
        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
          <span>Taxable: ₹{taxable.toFixed(2)}</span>
          <span>CGST+SGST (5%): ₹{gstAmount.toFixed(2)}</span>
        </div>
        <div className="flex items-baseline justify-between pt-1">
          <span className="font-heading text-sm font-bold text-foreground">Total Bill</span>
          <span className="font-mono text-lg font-black text-primary">₹{subtotal.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}
