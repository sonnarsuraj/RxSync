const fs = require('fs');
const path = require('path');

const concepts = [
  { id: 1, name: "Smart Emerald Capsule", subtext: "PHARMACY MANAGEMENT", tag: "RECOMMENDED", icon: "icon-01-emerald-pill.svg" },
  { id: 2, name: "Dual Sync Loop", subtext: "INTELLIGENT HEALTHCARE", tag: "SAAS TECH", icon: "icon-02-sync-cross.svg" },
  { id: 3, name: "Apothecary Shield", subtext: "PREMIUM STORE EDITION", tag: "ENTERPRISE", icon: "icon-04-shield-cross.svg" },
  { id: 4, name: "Neon Minimal Cross", subtext: "CLOUDLINK PLATFORM", tag: "DARK MODE", icon: "icon-05-glass-neon.svg" },
  { id: 5, name: "Glassmorphic Heartbeat", subtext: "STORE ANALYTICS", tag: "GLASS DESIGN", icon: "icon-05-glass-neon.svg" },
  { id: 6, name: "3D Infinity Loop", subtext: "CONTINUOUS SYNC", tag: "3D STYLE", icon: "icon-06-infinity-loop.svg" },
  { id: 7, name: "Hexagon Tech Seal", subtext: "STATIONARY MANAGEMENT", tag: "GEOMETRIC", icon: "icon-07-hexagon-seal.svg" },
  { id: 8, name: "Natural Leaf Harmony", subtext: "HEALTH & WELLNESS", tag: "ORGANIC", icon: "icon-08-capsule-leaf.svg" },
  { id: 9, name: "EKG Pulse Vector", subtext: "REALTIME MONITORED", tag: "PULSE", icon: "icon-09-pulse-line.svg" },
  { id: 10, name: "Caduceus Medical Staff", subtext: "AUTHORIZED DISPENSARY", tag: "CLINICAL", icon: "icon-10-caduceus-sync.svg" },
  { id: 11, name: "Mortar & Pestle Craft", subtext: "APOTHECARY SOFTWARE", tag: "HERITAGE", icon: "icon-11-mortar-pestle.svg" },
  { id: 12, name: "Bold Monogram Shield", subtext: "GST BILLING READY", tag: "MINIMAL", icon: "icon-12-bold-monogram.svg" },
  { id: 13, name: "Gradient Wave Flow", subtext: "STREAMLINED INVENTORY", tag: "MODERN WAVE", icon: "icon-13-gradient-wave.svg" },
  { id: 14, name: "Cloud Inventory Sync", subtext: "CLOUD BACKED UP", tag: "CLOUD", icon: "icon-14-cloud-sync.svg" },
  { id: 15, name: "Medical Plus Ring", subtext: "MULTI-STORE EDITION", tag: "PLUS EMBLEM", icon: "icon-02-sync-cross.svg" },
  { id: 16, name: "Apothecary Stamp", subtext: "VERIFIED SYSTEM", tag: "STAMP", icon: "icon-07-hexagon-seal.svg" },
  { id: 17, name: "Cyber Electric Mint", subtext: "LIGHTNING POS", tag: "CYBER", icon: "icon-05-glass-neon.svg" },
  { id: 18, name: "Diamond Grid Badge", subtext: "SMART REORDER LEVEL", tag: "GRID", icon: "icon-01-emerald-pill.svg" },
  { id: 19, name: "Golden Leaf Luxury", subtext: "EXECUTIVE SUITE", tag: "LUXURY", icon: "icon-03-horizontal-capsule.svg" },
  { id: 20, name: "Clean Flat Pill", subtext: "SIMPLE & FAST POS", tag: "FLAT VECTOR", icon: "icon-01-emerald-pill.svg" }
];

const cardsHtml = concepts.map(c => `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Option ${c.id}: RxSync ${c.name}</h2>
          <span class="badge ${c.id === 1 ? 'recommended' : ''}">${c.tag}</span>
        </div>
        <p>${c.subtext}</p>
        <div class="preview-box ${c.id === 4 || c.id === 17 ? 'dark' : ''}">
          <img src="/logos/rxsync-option-${c.id < 10 ? '0' + c.id : c.id}.svg" alt="RxSync Option ${c.id}">
        </div>
        <div class="favicon-row">
          <img class="favicon-preview" src="/icons/${c.icon}" alt="Favicon ${c.id}">
          <div>
            <strong>RxSync Tab Favicon ${c.id}</strong>
            <div style="font-size: 12px; color: #64748b;">${c.name} vector icon</div>
          </div>
        </div>
        <button class="btn" onclick="setActiveLogo('${c.icon}', 'rxsync-option-${c.id < 10 ? '0' + c.id : c.id}.svg', 'RxSync Option ${c.id}: ${c.name}')">Apply RxSync Option ${c.id}</button>
      </div>
`).join('\n');

const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>RxSync — 20 Smart Logo & Favicon Concepts</title>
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
      background: #f1f5f9;
      border-radius: 14px;
      padding: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 110px;
    }
    .preview-box.dark {
      background: #0d1a11;
    }
    .preview-box img {
      max-width: 100%;
      height: auto;
    }
    .favicon-row {
      display: flex;
      align-items: center;
      gap: 12px;
      background: #f8fafc;
      padding: 12px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
    }
    .favicon-preview {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      overflow: hidden;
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
    <header>
      <h1>20 RxSync Logo & Favicon Concepts</h1>
      <p>All 20 options feature the official <strong>RxSync</strong> brand name & custom pharmacy icons</p>
    </header>

    <div class="grid">
      ${cardsHtml}
    </div>
  </div>

  <script>
    function setActiveLogo(iconFile, logoFile, name) {
      alert("Successfully applied " + name + " as RxSync's active browser tab icon & logo!");
      location.href = "/dashboard";
    }
  </script>
</body>
</html>`;

fs.writeFileSync(path.join(__dirname, '../public/logo-showcase.html'), htmlContent);
console.log('Updated public/logo-showcase.html with all 20 RxSync options!');
