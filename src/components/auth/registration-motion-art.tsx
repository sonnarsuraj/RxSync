"use client";

import { useMemo } from "react";
import { Sparkles, Zap, Package, MessageCircle, ShieldCheck, CheckCircle2, Store, Phone, User, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";

export type RegistrationActiveField = "storeName" | "ownerFullName" | "phone" | "password" | "confirmPassword" | "ownerEmail" | null;

interface RegistrationMotionArtProps {
  activeField?: RegistrationActiveField;
  storeName?: string;
  ownerName?: string;
  phone?: string;
  email?: string;
  className?: string;
}

/**
 * High-end interactive motion graphics & character animation for RxSync registration & onboarding.
 * Features:
 * - "Dr. Rx" (friendly pharmacist character) with reactive poses, blinking eyes, and dynamic speech bubble.
 * - Live-updating illuminated pharmacy marquee that renders the store name in real time.
 * - Floating 3D-styled capsules and pills with gentle physics-inspired keyframe drift.
 * - Glassmorphic feature chips highlighting counter speed, FEFO expiry shield, and WhatsApp integration.
 */
export function RegistrationMotionArt({
  activeField = null,
  storeName = "",
  ownerName = "",
  phone = "",
  email = "",
  className,
}: RegistrationMotionArtProps) {
  const cleanStoreName = storeName.trim();
  const cleanOwnerName = ownerName.trim();

  // Dynamic contextual dialogue for Dr. Rx
  const dialogue = useMemo(() => {
    switch (activeField) {
      case "storeName":
        return cleanStoreName
          ? `"${cleanStoreName}" — that's going to look great on customer invoices!`
          : "What is your medical store called? We'll brand your bills with it.";
      case "ownerFullName":
        return cleanOwnerName
          ? `Welcome aboard, ${cleanOwnerName.split(" ")[0]}! You'll have complete store owner control.`
          : "Tell us your name so receipts and daily reports know who's in charge.";
      case "phone":
        return phone.trim()
          ? "We'll link this for instant WhatsApp bill sharing and account recovery."
          : "Enter your 10-digit mobile to enable WhatsApp bill sync for your customers.";
      case "ownerEmail":
        return "Your login identity. Daily closing summaries will land here every night.";
      case "password":
      case "confirmPassword":
        return "Bank-grade encrypted tenant isolation keeps your pharmacy data 100% private.";
      default:
        return "Welcome to RxSync! Let's set up your modern pharmacy counter in under a minute.";
    }
  }, [activeField, cleanStoreName, cleanOwnerName, phone]);

  return (
    <div
      className={cn(
        "relative flex w-full max-w-xl flex-col items-center justify-center overflow-hidden rounded-3xl border border-border/80 bg-gradient-to-br from-card via-card/90 to-primary/5 p-6 sm:p-8 shadow-2xl backdrop-blur-xl select-none",
        className,
      )}
    >
      {/* Background ambient lighting glows */}
      <div className="pointer-events-none absolute -top-24 -left-24 size-72 rounded-full bg-emerald-500/15 blur-3xl animate-pulse" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 size-80 rounded-full bg-primary/10 blur-3xl" />

      {/* Floating 3D Pill Capsules & Tablets (Keyframe float) */}
      {/* Capsule 1: Emerald & Cream (Top Right) */}
      <div
        className="pointer-events-none absolute top-6 right-8 z-10 flex items-center justify-center animate-[bounce_4s_ease-in-out_infinite] transition-transform duration-500"
        style={{ transform: activeField === "storeName" ? "scale(1.1) rotate(12deg)" : "rotate(-18deg)" }}
      >
        <div className="flex h-10 w-24 items-center overflow-hidden rounded-full border border-emerald-400/30 bg-card shadow-lg shadow-emerald-500/10">
          <div className="h-full w-1/2 bg-gradient-to-br from-emerald-600 to-emerald-700 flex items-center justify-center">
            <span className="text-[10px] font-black tracking-widest text-emerald-100">Rx</span>
          </div>
          <div className="h-full w-1/2 bg-white dark:bg-slate-200 flex items-center justify-center">
            <span className="size-2 rounded-full bg-emerald-400/40" />
          </div>
        </div>
      </div>

      {/* Capsule 2: Warm Amber Round Tablet (Top Left) */}
      <div
        className="pointer-events-none absolute top-14 left-6 z-10 size-11 rounded-full border-2 border-amber-300/40 bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-400/20 dark:to-amber-500/30 shadow-md shadow-amber-500/10 animate-[bounce_5s_ease-in-out_infinite] flex items-center justify-center rotate-45"
      >
        <div className="h-0.5 w-7 bg-amber-400/60 rounded-full" />
      </div>

      {/* Capsule 3: Mint scored lozenge (Bottom Left) */}
      <div
        className="pointer-events-none absolute bottom-8 left-8 z-10 flex h-7 w-14 items-center justify-center rounded-full border border-teal-300/30 bg-teal-50 dark:bg-teal-950/40 shadow-sm animate-[bounce_6s_ease-in-out_infinite] -rotate-12"
      >
        <div className="h-3.5 w-0.5 bg-teal-400/50 rounded-full" />
      </div>

      {/* 1. Live Interactive Pharmacy Marquee (Store Sign) */}
      <div
        className={cn(
          "relative z-20 w-full rounded-2xl border transition-all duration-500 p-4 mb-4 backdrop-blur-md",
          activeField === "storeName"
            ? "border-emerald-500/60 bg-emerald-500/10 shadow-[0_0_30px_rgba(16,185,129,0.18)] scale-[1.02]"
            : "border-border/70 bg-secondary/50 shadow-sm",
        )}
      >
        {/* Awning stripes decoration */}
        <div className="absolute -top-2 left-6 right-6 h-2 overflow-hidden rounded-t-sm flex opacity-85">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className={cn("flex-1 h-full", i % 2 === 0 ? "bg-emerald-600" : "bg-white dark:bg-slate-300")}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Glowing Medical Cross */}
            <div
              className={cn(
                "relative flex size-10 shrink-0 items-center justify-center rounded-xl transition-all duration-300",
                activeField === "storeName"
                  ? "bg-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)] scale-110"
                  : "bg-primary/10 text-primary border border-primary/20",
              )}
            >
              <div className="absolute size-2.5 bg-white/40 rounded-full animate-ping" />
              <svg className="size-5 font-bold" viewBox="0 0 24 24" fill="currentColor">
                <path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7V3z" />
              </svg>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                  {activeField === "storeName" ? "Editing Counter Sign" : "Pharmacy Counter"}
                </span>
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              </div>
              <h2 className="font-heading text-lg sm:text-xl font-black tracking-tight text-foreground truncate">
                {cleanStoreName || "Your Medical Store"}
              </h2>
            </div>
          </div>

          <div className="shrink-0 hidden sm:flex flex-col items-end text-right">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-3" /> POS Ready
            </span>
            <span className="text-[10px] text-muted-foreground mt-0.5">GST · FEFO · Batch</span>
          </div>
        </div>
      </div>

      {/* 2. Interactive Character: "Dr. Rx" (The Modern Pharmacist) */}
      <div className="relative z-20 flex flex-col items-center justify-center my-2">
        {/* Dynamic speech bubble from Dr. Rx */}
        <div className="relative mb-3 max-w-sm rounded-2xl border border-primary/25 bg-card/95 px-4 py-2.5 text-xs text-foreground shadow-lg shadow-primary/5 transition-all duration-300 text-center animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center justify-center gap-1.5 text-primary font-bold text-[11px] mb-0.5">
            <Sparkles className="size-3" /> Dr. Rx (Pharmacist Copilot)
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground font-medium">{dialogue}</p>
          {/* Speech bubble beak */}
          <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 size-3 rotate-45 border-b border-r border-primary/25 bg-card" />
        </div>

        {/* Vector Pharmacist Character Illustration */}
        <div className="relative size-52 sm:size-56 transition-transform duration-500 hover:scale-105">
          <svg viewBox="0 0 200 200" className="size-full overflow-visible drop-shadow-xl" aria-hidden="true">
            <defs>
              <linearGradient id="rxFaceGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fed7aa" />
                <stop offset="100%" stopColor="#fdba74" />
              </linearGradient>
              <linearGradient id="rxHairGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1e293b" />
                <stop offset="100%" stopColor="#0f172a" />
              </linearGradient>
              <linearGradient id="rxCoatGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#f1f5f9" />
              </linearGradient>
              <linearGradient id="rxStethGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#059669" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
            </defs>

            {/* Ambient character glow */}
            <circle cx="100" cy="110" r="75" fill="var(--primary)" opacity="0.08" />

            {/* Shoulders & White Pharmacist Lab Coat */}
            <path
              d="M 45 190 C 45 150, 65 135, 100 135 C 135 135, 155 150, 155 190 Z"
              fill="url(#rxCoatGrad)"
              stroke="#cbd5e1"
              strokeWidth="2"
            />
            {/* Emerald inner scrub top */}
            <polygon points="82,135 118,135 108,165 92,165" fill="#047857" />

            {/* Coat Lapels */}
            <path d="M 68 135 L 88 175 L 82 190" fill="none" stroke="#e2e8f0" strokeWidth="2.5" />
            <path d="M 132 135 L 112 175 L 118 190" fill="none" stroke="#e2e8f0" strokeWidth="2.5" />

            {/* Doctor's Stethoscope */}
            <path
              d="M 78 130 C 70 148, 70 170, 94 182 C 104 187, 114 182, 122 170 L 126 130"
              fill="none"
              stroke="url(#rxStethGrad)"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            {/* Stethoscope chest piece (metallic bell) */}
            <circle cx="94" cy="182" r="5" fill="#047857" stroke="#ffffff" strokeWidth="1.5" />

            {/* ID Badge Lanyard */}
            <path d="M 92 135 L 94 158 M 108 135 L 106 158" stroke="#10b981" strokeWidth="1.5" />
            <rect
              x="91"
              y="158"
              width="18"
              height="22"
              rx="3"
              fill="#ffffff"
              stroke="#cbd5e1"
              strokeWidth="1"
            />
            <rect x="94" y="161" width="12" height="4" rx="1" fill="#10b981" />
            <line x1="94" y1="168" x2="106" y2="168" stroke="#94a3b8" strokeWidth="1" />
            <line x1="94" y1="172" x2="102" y2="172" stroke="#94a3b8" strokeWidth="1" />

            {/* Neck */}
            <rect x="88" y="112" width="24" height="24" rx="4" fill="url(#rxFaceGrad)" />

            {/* Head */}
            <ellipse cx="100" cy="85" rx="34" ry="38" fill="url(#rxFaceGrad)" />

            {/* Ears */}
            <circle cx="65" cy="88" r="7" fill="url(#rxFaceGrad)" />
            <circle cx="135" cy="88" r="7" fill="url(#rxFaceGrad)" />

            {/* Hair */}
            <path
              d="M 64 80 C 64 50, 78 40, 100 40 C 122 40, 136 50, 136 80 C 130 65, 120 54, 100 54 C 80 54, 70 65, 64 80 Z"
              fill="url(#rxHairGrad)"
            />
            {/* Side hair quiff */}
            <path d="M 72 58 C 85 45, 115 45, 128 58" fill="none" stroke="#0f172a" strokeWidth="5" strokeLinecap="round" />

            {/* Stylish Glasses */}
            <rect x="74" y="74" width="22" height="18" rx="6" fill="#f8fafc" fillOpacity="0.4" stroke="#0f172a" strokeWidth="2.5" />
            <rect x="104" y="74" width="22" height="18" rx="6" fill="#f8fafc" fillOpacity="0.4" stroke="#0f172a" strokeWidth="2.5" />
            <line x1="96" y1="83" x2="104" y2="83" stroke="#0f172a" strokeWidth="2.5" />
            <line x1="66" y1="80" x2="74" y2="80" stroke="#0f172a" strokeWidth="2" />
            <line x1="126" y1="80" x2="134" y2="80" stroke="#0f172a" strokeWidth="2" />

            {/* Eyes (Blinking animation via transform) */}
            <g className="transition-all duration-300">
              <ellipse cx="85" cy="83" rx="3.5" ry="4" fill="#0f172a" />
              <circle cx="86" cy="81.5" r="1.2" fill="#ffffff" />
              <ellipse cx="115" cy="83" rx="3.5" ry="4" fill="#0f172a" />
              <circle cx="116" cy="81.5" r="1.2" fill="#ffffff" />
            </g>

            {/* Eyebrows */}
            <path
              d={activeField ? "M 75 69 Q 85 65 93 68" : "M 76 70 Q 85 68 93 71"}
              fill="none"
              stroke="#1e293b"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d={activeField ? "M 107 68 Q 115 65 125 69" : "M 107 71 Q 115 68 124 70"}
              fill="none"
              stroke="#1e293b"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Friendly Nose */}
            <path d="M 98 88 Q 102 93 98 96" fill="none" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" />

            {/* Warm Smile */}
            <path
              d={cleanStoreName || cleanOwnerName ? "M 88 102 Q 100 114 112 102" : "M 90 103 Q 100 110 110 103"}
              fill="none"
              stroke="#9a3412"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Reactive Gesture Overlay */}
            {activeField === "phone" ? (
              /* Phone held up in hand with signal waves */
              <g transform="translate(132, 115) rotate(-10)" className="animate-in fade-in duration-300">
                <rect x="0" y="0" width="24" height="42" rx="4" fill="#0f172a" stroke="#ffffff" strokeWidth="2" />
                <rect x="2" y="4" width="20" height="34" rx="2" fill="#22c55e" />
                <path d="M 7 18 L 10 22 L 17 14" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
                {/* Wave pulse */}
                <circle cx="12" cy="20" r="16" fill="none" stroke="#22c55e" strokeWidth="1.5" opacity="0.6" className="animate-ping" />
              </g>
            ) : activeField === "storeName" ? (
              /* Hand pointing upward toward store sign */
              <g transform="translate(130, 95)" className="animate-in fade-in duration-300">
                <path d="M 0 35 L 6 15 L 10 5 L 14 15 L 14 35 Z" fill="url(#rxFaceGrad)" stroke="#ea580c" strokeWidth="1" />
                <circle cx="10" cy="4" r="3" fill="#10b981" className="animate-ping" />
              </g>
            ) : activeField === "ownerFullName" ? (
              /* Friendly wave / thumbs up */
              <g transform="translate(132, 120)" className="animate-in fade-in duration-300">
                <circle cx="12" cy="12" r="10" fill="url(#rxFaceGrad)" stroke="#ea580c" strokeWidth="1" />
                <path d="M 8 12 L 12 6 L 16 12" fill="none" stroke="#9a3412" strokeWidth="2" strokeLinecap="round" />
                {/* Animated Pure SVG Sparkle */}
                <path
                  d="M 18 -2 Q 18 4 24 4 Q 18 4 18 10 Q 18 4 12 4 Q 18 4 18 -2 Z"
                  fill="#f59e0b"
                />
              </g>
            ) : null}
          </svg>
        </div>
      </div>

      {/* 3. Floating Glassmorphism Feature Trust Badges */}
      <div className="relative z-20 mt-3 grid w-full grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border p-2.5 transition-all duration-300",
            activeField === "storeName"
              ? "border-emerald-500/50 bg-emerald-500/10 shadow-sm"
              : "border-border/60 bg-card/60 backdrop-blur-sm",
          )}
        >
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Zap className="size-4" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold leading-tight text-foreground truncate">0.3s POS Billing</p>
            <p className="text-[10px] text-muted-foreground truncate">Fast counter sales</p>
          </div>
        </div>

        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border p-2.5 transition-all duration-300",
            activeField === "phone"
              ? "border-emerald-500/50 bg-emerald-500/10 shadow-sm"
              : "border-border/60 bg-card/60 backdrop-blur-sm",
          )}
        >
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#25D366]/15 text-[#25D366]">
            <MessageCircle className="size-4" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold leading-tight text-foreground truncate">WhatsApp Khata</p>
            <p className="text-[10px] text-muted-foreground truncate">1-tap bill delivery</p>
          </div>
        </div>

        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border p-2.5 transition-all duration-300",
            activeField === "ownerFullName"
              ? "border-emerald-500/50 bg-emerald-500/10 shadow-sm"
              : "border-border/60 bg-card/60 backdrop-blur-sm",
          )}
        >
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Package className="size-4" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold leading-tight text-foreground truncate">FEFO Expiry Shield</p>
            <p className="text-[10px] text-muted-foreground truncate">Zero dead stock</p>
          </div>
        </div>
      </div>
    </div>
  );
}

