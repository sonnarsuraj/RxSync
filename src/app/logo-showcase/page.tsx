"use client";

import Link from "next/link";
import { useState } from "react";

const wordmarks = [
  {
    "id": 1,
    "name": "Emerald & Gold Classic",
    "rxColor": "#1e3b26",
    "syncColor": "#f59e0b",
    "subtext": "EXECUTIVE SUITE",
    "tag": "POPULAR"
  },
  {
    "id": 2,
    "name": "Clinical Mint Modern",
    "rxColor": "#ffffff",
    "syncColor": "#22c55e",
    "subtext": "INTELLIGENT HEALTHCARE",
    "tag": "DARK MODE",
    "dark": true
  },
  {
    "id": 3,
    "name": "Slate & Emerald Bold",
    "rxColor": "#334155",
    "syncColor": "#3b6648",
    "subtext": "APOTHECARY SOFTWARE",
    "tag": "MODERN"
  },
  {
    "id": 4,
    "name": "Navy & Teal Tech",
    "rxColor": "#1e293b",
    "syncColor": "#0d9488",
    "subtext": "CLOUD POS PLATFORM",
    "tag": "CLEAN"
  },
  {
    "id": 5,
    "name": "Forest & Lime Fresh",
    "rxColor": "#14532d",
    "syncColor": "#84cc16",
    "subtext": "SMART STORE ANALYTICS",
    "tag": "FRESH"
  },
  {
    "id": 6,
    "name": "Monochrome Crisp",
    "rxColor": "#0f172a",
    "syncColor": "#10b981",
    "subtext": "INVENTORY & GST BILLING",
    "tag": "MINIMAL"
  },
  {
    "id": 7,
    "name": "Royal Purple & Mint",
    "rxColor": "#4c1d95",
    "syncColor": "#34d399",
    "subtext": "MULTI-STORE EDITION",
    "tag": "ROYAL"
  },
  {
    "id": 8,
    "name": "Charcoal & Amber",
    "rxColor": "#1f2937",
    "syncColor": "#d97706",
    "subtext": "RETAIL DISPENSARY",
    "tag": "WARM"
  },
  {
    "id": 9,
    "name": "Cyber Neon Mint",
    "rxColor": "#4ade80",
    "syncColor": "#ffffff",
    "subtext": "LIGHTNING FAST POS",
    "tag": "CYBER",
    "dark": true
  },
  {
    "id": 10,
    "name": "Heritage Blue & Emerald",
    "rxColor": "#1e3b26",
    "syncColor": "#2563eb",
    "subtext": "EST. PHARMACY SAAS",
    "tag": "CLASSIC"
  },
  {
    "id": 11,
    "name": "Minimal Outline",
    "rxColor": "#166534",
    "syncColor": "#0284c7",
    "subtext": "AUTOMATED ACCURACY",
    "tag": "OUTLINE"
  },
  {
    "id": 12,
    "name": "High-Contrast Dark",
    "rxColor": "#ffffff",
    "syncColor": "#10b981",
    "subtext": "PREMIUM STORE SUITE",
    "tag": "CONTRAST",
    "dark": true
  },
  {
    "id": 13,
    "name": "Teal & Warm Coral",
    "rxColor": "#0f766e",
    "syncColor": "#f97316",
    "subtext": "CUSTOMER & SUPPLIER DUES",
    "tag": "VIBRANT"
  },
  {
    "id": 14,
    "name": "Corporate Emerald",
    "rxColor": "#047857",
    "syncColor": "#475569",
    "subtext": "ENTERPRISE PHARMACY",
    "tag": "CORPORATE"
  },
  {
    "id": 15,
    "name": "Gold & Jade Luxury",
    "rxColor": "#b45309",
    "syncColor": "#059669",
    "subtext": "EXECUTIVE SUITE",
    "tag": "LUXURY"
  },
  {
    "id": 16,
    "name": "Minimal Uppercase",
    "rxColor": "#14532d",
    "syncColor": "#22c55e",
    "subtext": "DISPENSARY PLATFORM",
    "tag": "UPPERCASE"
  },
  {
    "id": 17,
    "name": "Soft Sage & Olive",
    "rxColor": "#3b6648",
    "syncColor": "#65a30d",
    "subtext": "HEALTH & WELLNESS",
    "tag": "ORGANIC"
  },
  {
    "id": 18,
    "name": "Indigo & Mint",
    "rxColor": "#3730a3",
    "syncColor": "#10b981",
    "subtext": "INTELLIGENT POS",
    "tag": "INDIGO"
  },
  {
    "id": 19,
    "name": "Dual Green Contrast",
    "rxColor": "#064e3b",
    "syncColor": "#10b981",
    "subtext": "LIVE INVENTORY SYNC",
    "tag": "DUAL GREEN"
  },
  {
    "id": 20,
    "name": "Midnight & Emerald",
    "rxColor": "#020617",
    "syncColor": "#059669",
    "subtext": "ALL-IN-ONE PHARMACY",
    "tag": "MIDNIGHT"
  }
];

export default function LogoShowcasePage() {
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const handleSelect = (w: typeof wordmarks[0]) => {
    setSelectedId(w.id);
    alert(`Applied RxSync Wordmark ${w.id}: ${w.name}!`);
  };

  return (
    <div className="min-h-screen bg-[#f8faf9] text-[#1c3826] py-10 px-4 sm:px-8">
      <div className="max-w-6xl mx-auto flex flex-col items-center">
        <header className="text-center mb-10">
          <h1 className="text-3xl sm:text-4xl font-black text-[#3b6648] tracking-tight mb-2">
            20 Pure Typography RxSync Wordmark Options
          </h1>
          <p className="text-slate-600 text-sm sm:text-base max-w-2xl">
            Pure typography brand logos — <strong>No icons on the left</strong>, focusing on typography, color pairings & taglines.
          </p>
          <div className="mt-4">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 text-xs font-bold text-white bg-[#3b6648] hover:bg-[#2d5237] px-4 py-2 rounded-lg transition-colors"
            >
              ← Back to Dashboard
            </Link>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 w-full">
          {wordmarks.map((w) => (
            <div
              key={w.id}
              className={`bg-white border rounded-2xl p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4 ${
                selectedId === w.id ? "ring-2 ring-[#3b6648] border-transparent" : "border-slate-200"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h2 className="text-base font-extrabold text-slate-900">
                    Wordmark {w.id}: {w.name}
                  </h2>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      w.id === 1 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {w.tag}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium mb-3">{w.subtext}</p>

                {/* Pure Wordmark Image */}
                <div
                  className={`rounded-xl p-4 flex items-center justify-center min-h-[110px] ${
                    w.dark ? "bg-[#0d1a11]" : "bg-slate-50 border border-slate-200"
                  }`}
                >
                  <img
                    src={`/logos/wordmark-${w.id < 10 ? '0' + w.id : w.id}.svg`}
                    alt={`RxSync Wordmark ${w.id}`}
                    className="max-h-20 w-auto"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSelect(w)}
                className="w-full bg-[#3b6648] hover:bg-[#2d5237] text-white font-bold text-xs py-2.5 px-4 rounded-xl transition-colors text-center"
              >
                Select Wordmark {w.id}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
