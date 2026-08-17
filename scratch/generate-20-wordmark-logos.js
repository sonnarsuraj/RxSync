const fs = require('fs');
const path = require('path');

const logosDir = path.join(__dirname, '../public/logos');
if (!fs.existsSync(logosDir)) {
  fs.mkdirSync(logosDir, { recursive: true });
}

const wordmarks = [
  { id: 1, name: "Emerald & Gold Classic", rxColor: "#1e3b26", syncColor: "#f59e0b", subtext: "EXECUTIVE SUITE", bg: "#f8fafc" },
  { id: 2, name: "Clinical Mint Modern", rxColor: "#ffffff", syncColor: "#22c55e", subtext: "INTELLIGENT HEALTHCARE", bg: "#0d1a11" },
  { id: 3, name: "Slate & Emerald Bold", rxColor: "#334155", syncColor: "#3b6648", subtext: "APOTHECARY SOFTWARE", bg: "#f8fafc" },
  { id: 4, name: "Navy & Teal Tech", rxColor: "#1e293b", syncColor: "#0d9488", subtext: "CLOUD POS PLATFORM", bg: "#f8fafc" },
  { id: 5, name: "Forest & Lime Fresh", rxColor: "#14532d", syncColor: "#84cc16", subtext: "SMART STORE ANALYTICS", bg: "#f8fafc" },
  { id: 6, name: "Monochrome Crisp", rxColor: "#0f172a", syncColor: "#10b981", subtext: "INVENTORY & GST BILLING", bg: "#f8fafc" },
  { id: 7, name: "Royal Purple & Mint", rxColor: "#4c1d95", syncColor: "#34d399", subtext: "MULTI-STORE EDITION", bg: "#f8fafc" },
  { id: 8, name: "Charcoal & Amber", rxColor: "#1f2937", syncColor: "#d97706", subtext: "RETAIL DISPENSARY", bg: "#f8fafc" },
  { id: 9, name: "Cyber Neon", rxColor: "#4ade80", syncColor: "#ffffff", subtext: "LIGHTNING FAST POS", bg: "#0f2115" },
  { id: 10, name: "Heritage Blue & Emerald", rxColor: "#1e3b26", syncColor: "#2563eb", subtext: "EST. PHARMACY SAAS", bg: "#f8fafc" },
  { id: 11, name: "Minimal Outline", rxColor: "#166534", syncColor: "#0284c7", subtext: "AUTOMATED ACCURACY", bg: "#f8fafc" },
  { id: 12, name: "High-Contrast Dark", rxColor: "#ffffff", syncColor: "#10b981", subtext: "PREMIUM STORE SUITE", bg: "#14291b" },
  { id: 13, name: "Teal & Warm Coral", rxColor: "#0f766e", syncColor: "#f97316", subtext: "CUSTOMER & SUPPLIER DUES", bg: "#f8fafc" },
  { id: 14, name: "Corporate Emerald", rxColor: "#047857", syncColor: "#475569", subtext: "ENTERPRISE PHARMACY", bg: "#f8fafc" },
  { id: 15, name: "Gold & Jade Luxury", rxColor: "#b45309", syncColor: "#059669", subtext: "EXECUTIVE SUITE", bg: "#f8fafc" },
  { id: 16, name: "Minimal Uppercase", rxColor: "#14532d", syncColor: "#22c55e", subtext: "DISPENSARY PLATFORM", bg: "#f8fafc" },
  { id: 17, name: "Soft Sage & Olive", rxColor: "#3b6648", syncColor: "#65a30d", subtext: "HEALTH & WELLNESS", bg: "#f8fafc" },
  { id: 18, name: "Indigo & Mint", rxColor: "#3730a3", syncColor: "#10b981", subtext: "INTELLIGENT POS", bg: "#f8fafc" },
  { id: 19, name: "Dual Green Contrast", rxColor: "#064e3b", syncColor: "#10b981", subtext: "LIVE INVENTORY SYNC", bg: "#f8fafc" },
  { id: 20, name: "Midnight & Emerald", rxColor: "#020617", syncColor: "#059669", subtext: "ALL-IN-ONE PHARMACY", bg: "#f8fafc" }
];

function generateWordmarkSVG(w) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 140" width="100%" height="100%">
  <rect width="500" height="140" fill="${w.bg}" rx="16"/>
  <!-- Pure Typography Wordmark: RxSync -->
  <text x="40" y="80" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="900" font-size="76" fill="${w.rxColor}" letter-spacing="-2">Rx<tspan fill="${w.syncColor}">Sync</tspan></text>
  <!-- Subtext Tagline -->
  <text x="42" y="112" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="700" font-size="15" fill="${w.bg === '#0d1a11' || w.bg === '#0f2115' || w.bg === '#14291b' ? '#94a3b8' : '#64748b'}" letter-spacing="4">${w.subtext}</text>
</svg>`;
}

wordmarks.forEach(w => {
  const filePath = path.join(logosDir, `wordmark-${w.id < 10 ? '0' + w.id : w.id}.svg`);
  fs.writeFileSync(filePath, generateWordmarkSVG(w));
});

console.log('Generated 20 pure typography RxSync wordmark logos!');
