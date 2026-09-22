"use client";

import { useState } from "react";
import {
  ScanBarcode,
  User,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Receipt,
  RotateCcw,
  Sparkles,
  CreditCard,
  Wallet,
  QrCode,
  ArrowRight,
  ShieldCheck,
  Check,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface Medicine {
  id: string;
  name: string;
  price: number;
  batch: string;
  exp: string;
  stock: number;
}

const MEDICINE_CATALOG: Medicine[] = [
  { id: "m1", name: "Paracetamol 650mg", price: 24.0, batch: "PCT2601", exp: "12/27", stock: 140 },
  { id: "m2", name: "Amoxicillin 500mg", price: 42.0, batch: "AMX2504", exp: "06/26", stock: 85 },
  { id: "m3", name: "Pantoprazole 40mg", price: 35.0, batch: "PNT2609", exp: "09/27", stock: 60 },
  { id: "m4", name: "Cetirizine 10mg", price: 18.0, batch: "CTZ2602", exp: "11/27", stock: 200 },
];

const CUSTOMERS = [
  { id: "c1", name: "Ramesh Sharma", phone: "9876543210", udhaar: 450.0 },
  { id: "c2", name: "Sunita Patel", phone: "9812345678", udhaar: 0.0 },
  { id: "c3", name: "Walk-in Customer", phone: "-", udhaar: 0.0 },
];

interface CartItem extends Medicine {
  qty: number;
}

// Matches the real invoice-number format (create_sale RPC: 'INV-' ||
// YYYYMMDD || '-0001') using today's actual date, not a static string —
// the previous hardcoded "INV-20260904-001" drifted further from today's
// real date every day this page was viewed, visibly contradicting the
// live date shown right next to it on the printed-receipt screen.
function demoInvoiceNumber() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `INV-${y}${m}${day}-0001`;
}

export function FullBillDemoWidget() {
  const [selectedCustomer, setSelectedCustomer] = useState(CUSTOMERS[0]);
  const [cart, setCart] = useState<CartItem[]>([
    { ...MEDICINE_CATALOG[0], qty: 2 },
    { ...MEDICINE_CATALOG[1], qty: 1 },
  ]);
  const [paymentMode, setPaymentMode] = useState<"cash" | "upi" | "udhaar">("cash");
  const [isCompleted, setIsCompleted] = useState(false);
  const [lastScanned, setLastScanned] = useState<string | null>(null);

  const addItemToCart = (med: Medicine) => {
    const existing = cart.find((item) => item.id === med.id);
    if (existing) {
      setCart(cart.map((item) => (item.id === med.id ? { ...item, qty: item.qty + 1 } : item)));
    } else {
      setCart([...cart, { ...med, qty: 1 }]);
    }
    setLastScanned(med.name);
    setTimeout(() => setLastScanned(null), 1200);
  };

  const updateQty = (id: string, delta: number) => {
    setCart(
      cart
        .map((item) => {
          if (item.id === id) {
            const newQty = item.qty + delta;
            return newQty > 0 ? { ...item, qty: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const removeItem = (id: string) => {
    setCart(cart.filter((item) => item.id !== id));
  };

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const gstAmount = subtotal * (5 / 105); // Reverse 5% GST
  const taxableAmount = subtotal - gstAmount;

  const handleCompleteBill = () => {
    if (cart.length === 0) return;
    setIsCompleted(true);
  };

  const handleResetDemo = () => {
    setIsCompleted(false);
    setSelectedCustomer(CUSTOMERS[0]);
    setCart([
      { ...MEDICINE_CATALOG[0], qty: 2 },
      { ...MEDICINE_CATALOG[1], qty: 1 },
    ]);
    setPaymentMode("cash");
  };

  return (
    <div className="w-full max-w-4xl mx-auto rounded-3xl border border-border bg-card p-4 sm:p-7 shadow-xl text-foreground">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-4 mb-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-xs font-bold text-primary uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5" /> Interactive Billing Simulator
          </span>
          <h3 className="font-heading text-xl font-black text-foreground mt-1">
            Try Billing a Customer Right Now
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetDemo}
            className="gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-primary" />
            Reset Demo
          </Button>
          <span className="font-mono text-xs text-muted-foreground bg-secondary px-2.5 py-1 rounded-lg border border-border">
            #{demoInvoiceNumber()}
          </span>
        </div>
      </div>

      {!isCompleted ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Customer & Item Selection */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* 1. Customer Selector */}
            <div className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-secondary/30 p-4">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-primary" /> Step 1: Select Customer
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {CUSTOMERS.map((cust) => {
                  const isSelected = selectedCustomer.id === cust.id;
                  return (
                    <button
                      key={cust.id}
                      type="button"
                      onClick={() => setSelectedCustomer(cust)}
                      className={`flex flex-col items-start p-2.5 rounded-xl text-left border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-primary/10 border-primary text-foreground font-bold shadow-xs"
                          : "bg-card border-border text-muted-foreground hover:border-primary/40"
                      }`}
                    >
                      <span className="text-xs font-bold text-foreground">{cust.name}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {cust.udhaar > 0 ? `Udhaar: ₹${cust.udhaar}` : cust.phone}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Medicine Barcode / Stock Catalog */}
            <div className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-secondary/30 p-3.5 sm:p-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <ScanBarcode className="h-3.5 w-3.5 text-primary" /> Step 2: Click to Scan / Add Stock
                </label>
                {lastScanned && (
                  <span className="text-[11px] font-bold text-primary animate-pulse">
                    ✓ Scanned {lastScanned}!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                {MEDICINE_CATALOG.map((med) => (
                  <button
                    key={med.id}
                    type="button"
                    onClick={() => addItemToCart(med)}
                    className="group flex items-center justify-between p-3 rounded-xl border border-border bg-card hover:border-primary hover:bg-primary/5 transition-all text-left cursor-pointer shadow-xs"
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate">
                        {med.name}
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-foreground">₹{med.price.toFixed(2)}</span>
                        <span className="font-mono bg-primary/10 text-primary px-1.5 py-0.2 rounded font-semibold text-[10px]">
                          Batch {med.batch}
                        </span>
                      </div>
                    </div>
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors shrink-0 ml-2">
                      <Plus className="h-3.5 w-3.5" />
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Select Payment Mode */}
            <div className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-secondary/30 p-3.5 sm:p-4">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <CreditCard className="h-3.5 w-3.5 text-primary" /> Step 3: Choose Payment Mode
              </label>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMode("cash")}
                  className={`flex items-center justify-center gap-1.5 p-2 sm:p-2.5 rounded-xl border text-[11px] sm:text-xs font-bold cursor-pointer transition-all ${
                    paymentMode === "cash"
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-card border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  <Wallet className="h-3.5 w-3.5 shrink-0" />
                  <span>Cash</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode("upi")}
                  className={`flex items-center justify-center gap-1.5 p-2 sm:p-2.5 rounded-xl border text-[11px] sm:text-xs font-bold cursor-pointer transition-all ${
                    paymentMode === "upi"
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-card border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5 shrink-0" />
                  <span>UPI / QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode("udhaar")}
                  className={`flex items-center justify-center gap-1.5 p-2 sm:p-2.5 rounded-xl border text-[11px] sm:text-xs font-bold cursor-pointer transition-all ${
                    paymentMode === "udhaar"
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-card border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  <Receipt className="h-3.5 w-3.5 shrink-0" />
                  <span>Udhaar</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Counter Bill Summary & Checkout */}
          <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div>
              <div className="flex items-center justify-between border-b border-dashed border-border pb-3 mb-3">
                <span className="font-heading text-sm font-bold text-foreground">
                  Counter Cart ({cart.reduce((s, i) => s + i.qty, 0)} items)
                </span>
                <span className="text-xs text-primary font-bold">{selectedCustomer.name}</span>
              </div>

              {cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
                  <Receipt className="h-8 w-8 text-muted-foreground/40 mb-2" />
                  <p className="text-xs font-medium">Cart is empty.</p>
                  <p className="text-[11px] text-muted-foreground/70">Click medicines on left to scan.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 max-h-[220px] overflow-y-auto pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-border/60 bg-secondary/20 text-xs"
                    >
                      <div className="flex flex-col">
                        <span className="font-bold text-foreground">{item.name}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          Batch {item.batch} (Exp {item.exp}) · FEFO
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 bg-card rounded-lg border border-border px-1.5 py-0.5">
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, -1)}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono font-bold text-xs px-1">{item.qty}</span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <span className="font-mono font-bold text-foreground min-w-[50px] text-right">
                          ₹{(item.price * item.qty).toFixed(2)}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="text-destructive/70 hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Calculations & Submit */}
            <div className="mt-5 pt-3 border-t border-dashed border-border flex flex-col gap-2">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Taxable Amount</span>
                <span className="font-mono">₹{taxableAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>CGST (2.5%) + SGST (2.5%)</span>
                <span className="font-mono">₹{gstAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-baseline pt-1 border-t border-border/50">
                <span className="font-heading text-base font-bold text-foreground">Grand Total</span>
                <span className="font-mono text-xl font-black text-primary">₹{subtotal.toFixed(2)}</span>
              </div>

              <Button
                size="lg"
                onClick={handleCompleteBill}
                disabled={cart.length === 0}
                className="mt-2 w-full gap-2 text-xs sm:text-sm font-extrabold shadow-md bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer animate-pulse-glow whitespace-nowrap overflow-hidden text-ellipsis px-3"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Complete & Print Tax Invoice</span>
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Printed Receipt Result Screen */
        <div className="flex flex-col items-center gap-6 py-6 animate-fadeIn">
          <div className="flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-bold text-primary">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Bill Successfully Recorded & Printed!
          </div>

          <div className="receipt-card-feed w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="text-center border-b border-dashed border-border pb-3">
              <p className="font-heading text-base font-extrabold text-[#14532d]">RxSync Demo Pharmacy</p>
              <p className="text-[11px] text-muted-foreground">GSTIN: 27AAAAA0000A1Z5 · License: MH-12345</p>
              <p className="font-mono text-[10px] text-muted-foreground mt-1">
                Receipt #{demoInvoiceNumber()} · {new Date().toLocaleDateString()}
              </p>
            </div>

            <div className="py-3 border-b border-dashed border-border text-xs flex flex-col gap-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Customer:</span>
                <span className="font-bold text-foreground">{selectedCustomer.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Payment Mode:</span>
                <span className="font-bold uppercase text-primary">{paymentMode}</span>
              </div>
            </div>

            <div className="py-3 border-b border-dashed border-border flex flex-col gap-2">
              {cart.map((item) => (
                <div key={item.id} className="flex justify-between text-xs">
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">
                      {item.name} × {item.qty}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      Batch {item.batch} (Exp {item.exp})
                    </span>
                  </div>
                  <span className="font-mono font-bold text-foreground">
                    ₹{(item.price * item.qty).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 flex flex-col gap-1 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Taxable Amount:</span>
                <span className="font-mono">₹{taxableAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>CGST + SGST (5%):</span>
                <span className="font-mono">₹{gstAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-border font-bold text-sm">
                <span className="font-heading text-foreground">Total Paid:</span>
                <span className="font-mono text-primary font-black">₹{subtotal.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              size="lg"
              render={<Link href="/signup" />}
              className="gap-2 font-extrabold shadow-lg bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer animate-pulse-glow"
            >
              <Sparkles className="h-4 w-4" />
              Start 14-Day Free Trial For Your Store
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={handleResetDemo}
              className="gap-1.5 font-semibold cursor-pointer"
            >
              <RotateCcw className="h-4 w-4 text-primary" />
              Bill Another Customer
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
