const fs = require('fs');
const path = require('path');

const wordmarks = [
  { id: 1, name: "Emerald & Gold Classic", rxColor: "#1e3b26", syncColor: "#f59e0b", subtext: "EXECUTIVE SUITE", tag: "POPULAR" },
  { id: 2, name: "Clinical Mint Modern", rxColor: "#ffffff", syncColor: "#22c55e", subtext: "INTELLIGENT HEALTHCARE", tag: "DARK MODE", dark: true },
  { id: 3, name: "Slate & Emerald Bold", rxColor: "#334155", syncColor: "#3b6648", subtext: "APOTHECARY SOFTWARE", tag: "MODERN" },
  { id: 4, name: "Navy & Teal Tech", rxColor: "#1e293b", syncColor: "#0d9488", subtext: "CLOUD POS PLATFORM", tag: "CLEAN" },
  { id: 5, name: "Forest & Lime Fresh", rxColor: "#14532d", syncColor: "#84cc16", subtext: "SMART STORE ANALYTICS", tag: "FRESH" },
  { id: 6, name: "Monochrome Crisp", rxColor: "#0f172a", syncColor: "#10b981", subtext: "INVENTORY & GST BILLING", tag: "MINIMAL" },
  { id: 7, name: "Royal Purple & Mint", rxColor: "#4c1d95", syncColor: "#34d399", subtext: "MULTI-STORE EDITION", tag: "ROYAL" },
  { id: 8, name: "Charcoal & Amber", rxColor: "#1f2937", syncColor: "#d97706", subtext: "RETAIL DISPENSARY", tag: "WARM" },
  { id: 9, name: "Cyber Neon Mint", rxColor: "#4ade80", syncColor: "#ffffff", subtext: "LIGHTNING FAST POS", tag: "CYBER", dark: true },
  { id: 10, name: "Heritage Blue & Emerald", rxColor: "#1e3b26", syncColor: "#2563eb", subtext: "EST. PHARMACY SAAS", tag: "CLASSIC" },
  { id: 11, name: "Minimal Outline", rxColor: "#166534", syncColor: "#0284c7", subtext: "AUTOMATED ACCURACY", tag: "OUTLINE" },
  { id: 12, name: "High-Contrast Dark", rxColor: "#ffffff", syncColor: "#10b981", subtext: "PREMIUM STORE SUITE", tag: "CONTRAST", dark: true },
  { id: 13, name: "Teal & Warm Coral", rxColor: "#0f766e", syncColor: "#f97316", subtext: "CUSTOMER & SUPPLIER DUES", tag: "VIBRANT" },
  { id: 14, name: "Corporate Emerald", rxColor: "#047857", syncColor: "#475569", subtext: "ENTERPRISE PHARMACY", tag: "CORPORATE" },
  { id: 15, name: "Gold & Jade Luxury", rxColor: "#b45309", syncColor: "#059669", subtext: "EXECUTIVE SUITE", tag: "LUXURY" },
  { id: 16, name: "Minimal Uppercase", rxColor: "#14532d", syncColor: "#22c55e", subtext: "DISPENSARY PLATFORM", tag: "UPPERCASE" },
  { id: 17, name: "Soft Sage & Olive", rxColor: "#3b6648", syncColor: "#65a30d", subtext: "HEALTH & WELLNESS", tag: "ORGANIC" },
  { id: 18, name: "Indigo & Mint", rxColor: "#3730a3", syncColor: "#10b981", subtext: "INTELLIGENT POS", tag: "INDIGO" },
  { id: 19, name: "Dual Green Contrast", rxColor: "#064e3b", syncColor: "#10b981", subtext: "LIVE INVENTORY SYNC", tag: "DUAL GREEN" },
  { id: 20, name: "Midnight & Emerald", rxColor: "#020617", syncColor: "#059669", subtext: "ALL-IN-ONE PHARMACY", tag: "MIDNIGHT" }
];

// 1. Generate HTML file
const cardsHtml = wordmarks.map(w => `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Wordmark ${w.id}: ${w.name}</h2>
          <span class="badge ${w.id === 1 ? 'recommended' : ''}">${w.tag}</span>
        </div>
        <p>${w.subtext}</p>
        <div class="preview-box ${w.dark ? 'dark' : ''}">
          <img src="/logos/wordmark-${w.id < 10 ? '0' + w.id : w.id}.svg" alt="RxSync Wordmark ${w.id}">
        </div>
        <button class="btn" onclick="setActiveWordmark('wordmark-${w.id < 10 ? '0' + w.id : w.id}.svg', 'RxSync Wordmark ${w.id}: ${w.name}')">Select Wordmark ${w.id}</button>
      </div>
`).join('\n');

const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RxSync — 20 Pure Typography Wordmark Logos</title>
  <link rel="icon" type="image/svg+xml" href="/icons/icon-01-emerald-pill.svg">
  <style>
    :root {
      --bg: #f8faf9;
      --card-bg: #ffffff;
      --text: #1c3826;
      --primary: #3b6648;
      --mint: #22c55e;
      --border: #e2e8f0;
    }
    body {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      margin: 0;
      padding: 40px 20px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .container {
      max-width: 1200px;
      width: 100%;
    }
    header {
      text-align: center;
      margin-bottom: 48px;
    }
    h1 {
      font-size: 36px;
      font-weight: 900;
      letter-spacing: -1px;
      margin: 0 0 12px 0;
      color: var(--primary);
    }
    p {
      color: #64748b;
      font-size: 16px;
      margin: 0;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
      gap: 24px;
    }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px;
      box-shadow: 0 8px 24px -8px rgba(28, 56, 38, 0.08);
      transition: transform 0.2s ease, box-shadow 0.2s ease;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .card:hover {
      transform: translateY(-4px);
      box-shadow: 0 16px 36px -10px rgba(28, 56, 38, 0.15);
    }
    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .badge {
      background: #e2e8f0;
      color: #334155;
      font-size: 11px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .badge.recommended {
      background: #dcfce7;
      color: #15803d;
    }
    .card-title {
      font-size: 16px;
      font-weight: 800;
      margin: 0;
    }
    .preview-box {
      background: #f8fafc;
      border-radius: 14px;
      padding: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 110px;
      border: 1px stroke #cbd5e1;
    }
    .preview-box.dark {
      background: #0d1a11;
    }
    .preview-box img {
      max-width: 100%;
      height: auto;
    }
    .btn {
      background: var(--primary);
      color: #ffffff;
      font-weight: 700;
      border: none;
      padding: 10px 18px;
      border-radius: 10px;
      cursor: pointer;
      font-size: 13px;
      transition: background 0.2s ease;
      text-align: center;
    }
    .btn:hover {
      background: #2d5237;
    }
  </style>
</head>
<body>
  <div class="container">
    header>
      <h1>20 Pure Typography RxSync Wordmark Options</h1>
      <p>Pure typography logos — <strong>No icons</strong>, just clean brand typography & color pairings</p>
    </header>

    <div class="grid">
      ${cardsHtml}
    </div>
  </div>

  <script>
    function setActiveWordmark(file, name) {
      alert("Selected " + name + "!");
      location.href = "/dashboard";
    }
  </script>
</body>
</html>`;

fs.writeFileSync(path.join(__dirname, '../public/logo-showcase.html'), htmlContent);

// 2. Generate Next.js page
const tsxContent = `"use client";

import Link from "next/link";
import { useState } from "react";

const wordmarks = ${JSON.stringify(wordmarks, null, 2)};

export default function LogoShowcasePage() {
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const handleSelect = (w: typeof wordmarks[0]) => {
    setSelectedId(w.id);
    alert(\`Applied RxSync Wordmark \${w.id}: \${w.name}!\`);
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
              className={\`bg-white border rounded-2xl p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4 \${
                selectedId === w.id ? "ring-2 ring-[#3b6648] border-transparent" : "border-slate-200"
              }\`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h2 className="text-base font-extrabold text-slate-900">
                    Wordmark {w.id}: {w.name}
                  </h2>
                  <span
                    className={\`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider \${
                      w.id === 1 ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                    }\`}
                  >
                    {w.tag}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium mb-3">{w.subtext}</p>

                {/* Pure Wordmark Image */}
                <div
                  className={\`rounded-xl p-4 flex items-center justify-center min-h-[110px] \${
                    w.dark ? "bg-[#0d1a11]" : "bg-slate-50 border border-slate-200"
                  }\`}
                >
                  <img
                    src={\`/logos/wordmark-\${w.id < 10 ? '0' + w.id : w.id}.svg\`}
                    alt={\`RxSync Wordmark \${w.id}\`}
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
`;

fs.writeFileSync(path.join(__dirname, '../src/app/logo-showcase/page.tsx'), tsxContent);
console.log('Updated showcase files with 20 pure typography wordmark logos!');
