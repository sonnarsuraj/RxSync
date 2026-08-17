const fs = require('fs');
const path = require('path');

const logosDir = path.join(__dirname, '../public/logos');
if (!fs.existsSync(logosDir)) {
  fs.mkdirSync(logosDir, { recursive: true });
}

const concepts = [
  { id: 1, name: "Smart Emerald Capsule", primaryColor: "#3b6648", accentColor: "#22c55e", subtext: "PHARMACY MANAGEMENT", tag: "RECOMMENDED" },
  { id: 2, name: "Dual Sync Loop", primaryColor: "#2d5237", accentColor: "#4ade80", subtext: "INTELLIGENT HEALTHCARE", tag: "SAAS TECH" },
  { id: 3, name: "Apothecary Shield", primaryColor: "#1e3b26", accentColor: "#fbbf24", subtext: "PREMIUM STORE EDITION", tag: "ENTERPRISE" },
  { id: 4, name: "Neon Minimal Cross", primaryColor: "#182e1f", accentColor: "#34d399", subtext: "CLOUDLINK PLATFORM", tag: "DARK MODE" },
  { id: 5, name: "Glassmorphic Heartbeat", primaryColor: "#23422d", accentColor: "#86efac", subtext: "STORE ANALYTICS", tag: "GLASS DESIGN" },
  { id: 6, name: "3D Infinity Loop", primaryColor: "#1b3824", accentColor: "#f59e0b", subtext: "CONTINUOUS SYNC", tag: "3D STYLE" },
  { id: 7, name: "Hexagon Tech Seal", primaryColor: "#3b6648", accentColor: "#fbbf24", subtext: "STATIONARY MANAGEMENT", tag: "GEOMETRIC" },
  { id: 8, name: "Natural Leaf Harmony", primaryColor: "#2d5237", accentColor: "#4ade80", subtext: "HEALTH & WELLNESS", tag: "ORGANIC" },
  { id: 9, name: "EKG Pulse Vector", primaryColor: "#1b3d27", accentColor: "#86efac", subtext: "REALTIME MONITORED", tag: "PULSE" },
  { id: 10, name: "Caduceus Medical Staff", primaryColor: "#2a4d34", accentColor: "#eab308", subtext: "AUTHORIZED DISPENSARY", tag: "CLINICAL" },
  { id: 11, name: "Mortar & Pestle Craft", primaryColor: "#23422d", accentColor: "#4ade80", subtext: "APOTHECARY SOFTWARE", tag: "HERITAGE" },
  { id: 12, name: "Bold Monogram Shield", primaryColor: "#3b6648", accentColor: "#ffffff", subtext: "GST BILLING READY", tag: "MINIMAL" },
  { id: 13, name: "Gradient Wave Flow", primaryColor: "#14291b", accentColor: "#34d399", subtext: "STREAMLINED INVENTORY", tag: "MODERN WAVE" },
  { id: 14, name: "Cloud Inventory Sync", primaryColor: "#2e573a", accentColor: "#22c55e", subtext: "CLOUD BACKED UP", tag: "CLOUD" },
  { id: 15, name: "Medical Plus Ring", primaryColor: "#1e3b26", accentColor: "#86efac", subtext: "MULTI-STORE EDITION", tag: "PLUS EMBLEM" },
  { id: 16, name: "Apothecary Stamp", primaryColor: "#2d5237", accentColor: "#fbbf24", subtext: "VERIFIED SYSTEM", tag: "STAMP" },
  { id: 17, name: "Cyber Electric Mint", primaryColor: "#0f2115", accentColor: "#4ade80", subtext: "LIGHTNING POS", tag: "CYBER" },
  { id: 18, name: "Diamond Grid Badge", primaryColor: "#3b6648", accentColor: "#34d399", subtext: "SMART REORDER LEVEL", tag: "GRID" },
  { id: 19, name: "Golden Leaf Luxury", primaryColor: "#1e3b26", accentColor: "#f59e0b", subtext: "EXECUTIVE SUITE", tag: "LUXURY" },
  { id: 20, name: "Clean Flat Pill", primaryColor: "#22c55e", accentColor: "#15803d", subtext: "SIMPLE & FAST POS", tag: "FLAT VECTOR" }
];

function generateSVG(c) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 180" width="100%" height="100%">
  <defs>
    <linearGradient id="g${c.id}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c.primaryColor}"/>
      <stop offset="100%" stop-color="#0a170f"/>
    </linearGradient>
    <filter id="s${c.id}" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#0a170f" flood-opacity="0.25"/>
    </filter>
  </defs>

  <!-- Logo Icon Container -->
  <g filter="url(#s${c.id})">
    <rect x="20" y="20" width="140" height="140" rx="40" fill="url(#g${c.id})"/>
    <rect x="26" y="26" width="128" height="128" rx="34" fill="none" stroke="${c.accentColor}" stroke-width="4" stroke-opacity="0.3"/>
    
    <!-- Central Pill & Cross Symbol -->
    <g transform="translate(90, 90) rotate(-25)">
      <rect x="-42" y="-18" width="84" height="36" rx="18" fill="#ffffff"/>
      <path d="M 0 -18 H 42 C 51.9 -18 60 -9.9 60 0 C 60 9.9 51.9 18 42 18 H 0 Z" fill="${c.accentColor}"/>
      <line x1="0" y1="-18" x2="0" y2="18" stroke="#0a170f" stroke-width="4"/>
    </g>
  </g>

  <!-- RxSync Brand Text -->
  <g transform="translate(190, 112)">
    <text font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="78" fill="${c.primaryColor === '#0f2115' || c.primaryColor === '#182e1f' ? '#ffffff' : '#1b3824'}" letter-spacing="-2">Rx<tspan fill="${c.accentColor}">Sync</tspan></text>
    <text x="5" y="32" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="16" fill="#64748b" letter-spacing="4">${c.subtext}</text>
  </g>
</svg>`;
}

concepts.forEach(c => {
  const filePath = path.join(logosDir, `rxsync-option-${c.id < 10 ? '0' + c.id : c.id}.svg`);
  fs.writeFileSync(filePath, generateSVG(c));
});

console.log('Generated 20 RxSync full logos in public/logos!');
