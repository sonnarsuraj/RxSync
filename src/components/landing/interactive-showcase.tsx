"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  FileText,
  MessageCircle,
  Printer,
  QrCode,
  Receipt,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Zap,
} from "lucide-react";
import { type LandingCopy } from "@/components/landing/landing-copy";
import { cn } from "@/lib/utils";

interface InteractiveShowcaseProps {
  copy: LandingCopy["demo"];
  extra: LandingCopy["extra"];
  primaryCtaClass: string;
  serifClass: string;
}

const DEMO_ITEMS = [
  { name: "Dolo 650mg Strip", batch: "B204", exp: "11/27", mrp: "₹34.50", qty: "2", disc: "10%", total: "₹62.10" },
  { name: "Augmentin 625 Duo", batch: "K891", exp: "08/27", mrp: "₹201.00", qty: "1", disc: "5%", total: "₹190.95", free: true },
  { name: "Betadine 10% Ointment", batch: "M412", exp: "04/28", mrp: "₹115.00", qty: "1", disc: "0%", total: "₹115.00" },
];

export function InteractiveShowcase({ copy, extra, primaryCtaClass, serifClass }: InteractiveShowcaseProps) {
  const [activeTab, setActiveTab] = useState<"pos" | "invoice" | "udhaar" | "expiry">("pos");
  const [udhaarView, setUdhaarView] = useState<"none" | "whatsapp" | "voucher">("none");
  const [selectedPayMode, setSelectedPayMode] = useState<number>(1); // UPI QR default
  const [returnPreview, setReturnPreview] = useState(false);

  const info = copy.tabInfo[activeTab];

  return (
    <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-start gap-10 px-4 sm:px-8 lg:grid-cols-12 lg:gap-8">
      {/* Left Column: Interactive Interactive Frame */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        {/* Tab Switcher Pills */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted/80 p-1.5 sm:flex sm:flex-wrap sm:gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("pos")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-[13px]",
              activeTab === "pos"
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:bg-card/50 hover:text-foreground",
            )}
          >
            <Zap className="size-3.5 text-primary" aria-hidden />
            <span>{copy.tabs.pos}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("invoice")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-[13px]",
              activeTab === "invoice"
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:bg-card/50 hover:text-foreground",
            )}
          >
            <Receipt className="size-3.5 text-primary" aria-hidden />
            <span>{copy.tabs.invoice}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("udhaar")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-[13px]",
              activeTab === "udhaar"
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:bg-card/50 hover:text-foreground",
            )}
          >
            <MessageCircle className="size-3.5 text-success" aria-hidden />
            <span>{copy.tabs.udhaar}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("expiry")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all sm:text-[13px]",
              activeTab === "expiry"
                ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                : "text-muted-foreground hover:bg-card/50 hover:text-foreground",
            )}
          >
            <Clock className="size-3.5 text-warning" aria-hidden />
            <span>{copy.tabs.expiry}</span>
          </button>
        </div>

        {/* Display Container */}
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xl transition-all">
          {/* TAB 1: QUICK POS BILLING */}
          {activeTab === "pos" && (
            <div className="p-4 sm:p-6 animate-in fade-in duration-200">
              {/* Window Header */}
              <div className="mb-4 flex items-center justify-between rounded-lg bg-muted/70 p-3">
                <div className="flex items-center gap-2">
                  <span className="size-3 rounded-full bg-destructive/60" />
                  <span className="size-3 rounded-full bg-warning/60" />
                  <span className="size-3 rounded-full bg-success/60" />
                  <span className="ml-2 text-[11px] font-semibold text-muted-foreground">{copy.window}</span>
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  {copy.keys.map((k) => (
                    <span key={k} className="rounded bg-card px-2 py-0.5 text-[11px] font-bold text-foreground shadow-2xs">
                      {k}
                    </span>
                  ))}
                </div>
              </div>

              {/* Search Bar */}
              <div className="mb-3 flex items-center gap-3 rounded-lg bg-muted/50 p-3 ring-1 ring-border/50">
                <Search className="size-5 text-foreground" aria-hidden />
                <span className="flex-1 text-sm font-medium text-foreground">Dolo 650</span>
                <span className="rounded bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground shadow-2xs">
                  {copy.scanOrType}
                </span>
              </div>

              {/* FEFO Tag notification */}
              <div className="mb-3 flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary font-medium">
                <Sparkles className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{extra.fefoBanner}</span>
              </div>

              {/* Desktop table view */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-muted/50 text-muted-foreground">
                      {copy.head.map((h, i) => (
                        <th
                          key={h}
                          className={cn(
                            "py-2.5 font-semibold",
                            i === 0 ? "px-3" : "px-2",
                            i === 6 && "px-3 text-right",
                          )}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40 text-foreground">
                    {DEMO_ITEMS.map((row, i) => (
                      <tr key={row.name} className={i % 2 ? "bg-muted/20" : undefined}>
                        <td className="px-3 py-2.5 font-semibold">
                          <div className="flex items-center gap-1.5">
                            <span>{row.name}</span>
                            {row.free && (
                              <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-bold text-success">
                                {extra.freeTag}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 font-mono text-xs">{row.batch}</td>
                        <td className="px-2 py-2.5 font-semibold text-success">{row.exp}</td>
                        <td className="px-2 py-2.5 text-muted-foreground">{row.mrp}</td>
                        <td className="px-2 py-2.5 font-bold">{row.qty}</td>
                        <td className="px-2 py-2.5 text-warning">{row.disc}</td>
                        <td className="px-3 py-2.5 text-right font-bold">{row.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile stacked view */}
              <div className="flex flex-col gap-2 sm:hidden">
                {DEMO_ITEMS.map((item) => (
                  <div key={item.name} className="flex flex-col gap-1.5 rounded-xl bg-muted/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-foreground">{item.name}</span>
                      <span className="text-sm font-bold text-foreground">{item.total}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                        {item.batch}
                      </span>
                      <span className="text-[11px] font-semibold text-success">
                        {copy.exp} {item.exp}
                      </span>
                      <span>·</span>
                      <span>
                        {copy.mrp} {item.mrp}
                      </span>
                      <span>·</span>
                      <span className="font-medium text-foreground">
                        {copy.qty} {item.qty}
                      </span>
                      {item.free && (
                        <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-bold text-success">
                          {extra.freeTag}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Total & Tenders */}
              <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl bg-muted/60 p-4 sm:flex-row sm:items-center sm:gap-4">
                <div>
                  <span className="block text-xs text-muted-foreground">{copy.grandTotal}</span>
                  <span className={cn(serifClass, "text-2xl font-semibold text-foreground")}>₹368.05</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-xs font-semibold sm:flex sm:flex-wrap sm:gap-2 sm:text-[13px]">
                  {copy.pay.map((mode, idx) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSelectedPayMode(idx)}
                      className={cn(
                        "rounded-lg px-2.5 py-2 text-center transition-all sm:px-3.5",
                        selectedPayMode === idx
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "bg-card text-foreground hover:bg-card/80",
                      )}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AUTHENTIC GST TAX INVOICE & UPI QR */}
          {activeTab === "invoice" && (
            <div className="p-4 sm:p-6 animate-in fade-in duration-200">
              <div className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs">
                {/* Invoice Top Header */}
                <div className="border-b border-border/70 pb-3 text-center">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-primary">{extra.taxInvoice}</span>
                  <h4 className={cn(serifClass, "mt-0.5 text-base sm:text-lg font-semibold tracking-tight text-foreground")}>
                    {copy.invoicePreview.storeName}
                  </h4>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground font-medium">
                    <span>{copy.invoicePreview.dlNo}</span>
                    <span>•</span>
                    <span className="font-mono">{copy.invoicePreview.gstin}</span>
                  </div>
                </div>

                {/* Patient & Bill Meta */}
                <div className="grid grid-cols-2 gap-2 border-b border-border/60 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-foreground">{copy.invoicePreview.billTo}</p>
                    <p className="text-muted-foreground text-[11px]">{copy.invoicePreview.doctor}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-bold text-foreground">{copy.invoicePreview.invNo}</p>
                    <p className="text-muted-foreground text-[11px]">{copy.invoicePreview.date}</p>
                  </div>
                </div>

                {/* Items Sample Table */}
                <div className="my-2 text-[12px]">
                  <div className="grid grid-cols-12 border-b border-border/60 pb-1.5 font-bold text-muted-foreground text-[11px]">
                    <div className="col-span-5">{extra.invItem}</div>
                    <div className="col-span-2 text-center">{extra.invBatch}</div>
                    <div className="col-span-2 text-center">{extra.invQty}</div>
                    <div className="col-span-3 text-right">{extra.invAmount}</div>
                  </div>
                  <div className="divide-y divide-border/30">
                    <div className="grid grid-cols-12 py-1.5">
                      <div className="col-span-5 font-medium truncate">Dolo 650 (300490)</div>
                      <div className="col-span-2 text-center font-mono text-[11px]">B204</div>
                      <div className="col-span-2 text-center">2</div>
                      <div className="col-span-3 text-right font-semibold">₹62.10</div>
                    </div>
                    <div className="grid grid-cols-12 py-1.5">
                      <div className="col-span-5 font-medium truncate">Augmentin 625 (300410)</div>
                      <div className="col-span-2 text-center font-mono text-[11px]">K891</div>
                      <div className="col-span-2 text-center">{extra.freeQty}</div>
                      <div className="col-span-3 text-right font-semibold">₹190.95</div>
                    </div>
                    <div className="grid grid-cols-12 py-1.5">
                      <div className="col-span-5 font-medium truncate">Betadine 10% (300490)</div>
                      <div className="col-span-2 text-center font-mono text-[11px]">M412</div>
                      <div className="col-span-2 text-center">1</div>
                      <div className="col-span-3 text-right font-semibold">₹115.00</div>
                    </div>
                  </div>
                </div>

                {/* Tax summary breakdown */}
                <div className="rounded-lg bg-muted/40 p-2.5 text-[11px] text-muted-foreground font-mono">
                  {copy.invoicePreview.taxSummary}
                </div>

                {/* Bottom Total & QR Code Area */}
                <div className="mt-3 flex items-center justify-between rounded-xl bg-muted/60 p-3 sm:p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex size-14 sm:size-16 items-center justify-center rounded-lg bg-card p-1 shadow-xs border border-border">
                      <QrCode className="size-12 sm:size-14 text-foreground" aria-hidden />
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold text-foreground">{extra.upiQr}</span>
                      <span className="text-[11px] text-muted-foreground">{copy.invoicePreview.scanQr}</span>
                      <div className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold text-primary">
                        <span>PhonePe</span> · <span>GPay</span> · <span>Paytm</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="block text-[11px] text-muted-foreground uppercase font-bold">{extra.totalBill}</span>
                    <span className={cn(serifClass, "text-xl sm:text-2xl font-bold text-foreground")}>₹368.05</span>
                  </div>
                </div>
              </div>

              {/* Format badges */}
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Printer className="size-3.5 text-primary" aria-hidden />
                  <span>{extra.formats}</span>
                </span>
                <span className="font-semibold text-success">✓ {extra.gstLine}</span>
              </div>
            </div>
          )}

          {/* TAB 3: UDHAAR LEDGER & WHATSAPP */}
          {activeTab === "udhaar" && (
            <div className="p-4 sm:p-6 animate-in fade-in duration-200">
              {/* Customer Header Card */}
              <div className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <div className="flex items-center justify-between border-b border-border/60 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-full bg-primary/15 font-bold text-primary">
                      RP
                    </div>
                    <div>
                      <h4 className="font-semibold text-foreground text-sm sm:text-base">
                        {copy.udhaarPreview.customer}
                      </h4>
                      <p className="text-xs text-muted-foreground font-mono">{copy.udhaarPreview.phone}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-muted-foreground block">{copy.udhaarPreview.dueLabel}</span>
                    <span className="text-lg sm:text-xl font-bold text-warning">
                      {copy.udhaarPreview.balance}
                    </span>
                  </div>
                </div>

                {/* Ledger Entries */}
                <div className="my-3 space-y-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {extra.ledgerHistory}
                  </span>
                  <div className="divide-y divide-border/40 text-xs">
                    {copy.udhaarPreview.history.map(([date, desc, amt]) => (
                      <div key={desc} className="flex items-center justify-between py-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {date}
                          </span>
                          <span className="text-foreground font-medium">{desc}</span>
                        </div>
                        <span
                          className={cn(
                            "font-bold font-mono",
                            amt.startsWith("-") ? "text-success" : "text-warning",
                          )}
                        >
                          {amt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    aria-pressed={udhaarView === "whatsapp"}
                    onClick={() => setUdhaarView(udhaarView === "whatsapp" ? "none" : "whatsapp")}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-2 rounded-xl bg-success px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105",
                      udhaarView === "whatsapp" && "ring-2 ring-success/40 ring-offset-2 ring-offset-card",
                    )}
                  >
                    <Send className="size-3.5" aria-hidden />
                    <span>{copy.udhaarPreview.sendWhatsApp}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={udhaarView === "voucher"}
                    onClick={() => setUdhaarView(udhaarView === "voucher" ? "none" : "voucher")}
                    className={cn(
                      "flex items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/60 px-3.5 py-2.5 text-xs font-semibold text-foreground transition-all hover:bg-muted",
                      udhaarView === "voucher" && "ring-2 ring-primary/30 ring-offset-2 ring-offset-card",
                    )}
                  >
                    <FileText className="size-3.5 text-primary" aria-hidden />
                    <span>{copy.udhaarPreview.printReceipt}</span>
                  </button>
                </div>

                {udhaarView === "whatsapp" && (
                  <div className="mt-3 animate-in fade-in duration-200">
                    <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-success/10 p-3 text-xs leading-relaxed text-foreground ring-1 ring-success/20">
                      {extra.waMessage}
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {extra.waSent} · {extra.sampleNote}
                    </p>
                  </div>
                )}
                {udhaarView === "voucher" && (
                  <div className="mt-3 animate-in fade-in duration-200">
                    <div className="rounded-lg border border-dashed border-border bg-muted/30 p-3 text-center text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-primary">{extra.voucherTitle}</p>
                      <p className="mt-1 font-semibold text-foreground">{copy.invoicePreview.storeName}</p>
                      <p className="mt-2 text-foreground">{extra.voucherReceived}</p>
                      <p className="mt-0.5 font-semibold text-warning">{extra.voucherBalance}</p>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">{extra.sampleNote}</p>
                  </div>
                )}
              </div>

              {/* Advance and Guard statement */}
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>{extra.creditLine}</span>
                <span className="font-semibold text-primary">{extra.ledgerBadge}</span>
              </div>
            </div>
          )}

          {/* TAB 4: EXPIRY CONTROL & STOCKIST RETURNS */}
          {activeTab === "expiry" && (
            <div className="p-4 sm:p-6 animate-in fade-in duration-200">
              <div className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                {/* Expiry Radar Header */}
                <div className="flex items-center justify-between border-b border-border/60 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-400/15 text-warning">
                      <Clock className="size-4" aria-hidden />
                    </span>
                    <div>
                      <h4 className="font-semibold text-foreground text-sm">{copy.expiryPreview.badge}</h4>
                      <p className="text-[11px] text-muted-foreground">{extra.radarSub}</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive">
                    {extra.nearExpiry}
                  </span>
                </div>

                {/* Expiry Items List */}
                <div className="my-3 divide-y divide-border/40 text-xs">
                  {copy.expiryPreview.items.map(([name, batch, expStatus, tone]) => (
                    <div key={name} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-foreground">{name}</p>
                        <p className="text-[11px] text-muted-foreground">{batch}</p>
                      </div>
                      <div className="text-right">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold",
                            tone === "urgent" && "bg-destructive/15 text-destructive",
                            tone === "warning" && "bg-amber-100 dark:bg-amber-400/15 text-warning",
                            tone === "fefo" && "bg-success/15 text-success",
                          )}
                        >
                          {expStatus}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Stockist Return Action Card */}
                <div className="mt-3 rounded-lg bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground mb-2">
                    {copy.expiryPreview.fefoNote}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReturnPreview((v) => !v)}
                    aria-expanded={returnPreview}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-card border border-border/80 py-2 text-xs font-semibold text-foreground shadow-2xs transition-all hover:bg-muted"
                  >
                    <ShieldAlert className="size-3.5 text-warning" aria-hidden />
                    <span>{returnPreview ? copy.expiryPreview.returnDone.hide : copy.expiryPreview.returnCta}</span>
                  </button>

                  {returnPreview ? (
                    <div className="mt-3 rounded-lg border border-success/30 bg-card p-3 text-xs">
                      <p className="mb-2 flex items-center gap-1.5 font-semibold text-success">
                        <CheckCircle2 className="size-4" aria-hidden />
                        {copy.expiryPreview.returnDone.title}
                      </p>
                      <dl className="divide-y divide-border/40">
                        {copy.expiryPreview.returnDone.rows.map(([label, value]) => (
                          <div key={label} className="flex justify-between gap-3 py-1.5">
                            <dt className="text-muted-foreground">{label}</dt>
                            <dd className="text-right font-semibold text-foreground">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="mt-2 text-[11px] text-muted-foreground">{copy.expiryPreview.returnDone.note}</p>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Bottom advice */}
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>{extra.expiryLine}</span>
                <span className="font-semibold text-success">{extra.expiryBadge}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Contextual Description & CTA */}
      <div className="flex flex-col items-start gap-4 lg:col-span-5">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
          {copy.eyebrow}
        </span>
        <h2 className={cn(serifClass, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[38px]")}>
          {info.title}
        </h2>
        <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-base">
          {info.text}
        </p>
        <ul className="flex flex-col gap-3 py-2">
          {info.ticks.map((t) => (
            <li key={t} className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span className="text-sm font-medium text-foreground">{t}</span>
            </li>
          ))}
        </ul>
        <Link href="/signup" className={cn(primaryCtaClass, "px-6 py-3.5 mt-1")}>
          {info.cta}
        </Link>
      </div>
    </div>
  );
}
