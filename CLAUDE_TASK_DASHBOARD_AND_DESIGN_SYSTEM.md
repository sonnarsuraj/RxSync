# 💊 RxSync: All-in-One Master Implementation Document for Claude

> **Instructions for Claude / AI Engineer:**
> This document contains the complete specification, global design system tokens, component architecture, database schemas, and step-by-step code instructions to:
> 1. Overhaul the desktop dashboard at `src/app/dashboard/` based on the approved prototype in `design-previews/dashboard-desktop.html`.
> 2. Standardize the **entire RxSync project** (from Login to Logout across all routes) to this unified quiet-luxury enterprise UI/UX design system.
>
> Follow every rule, color code, and component behavior described below.

> [!IMPORTANT]
> ### 🚨 CRITICAL RULE: MOBILE & IPAD (TABLET) DASHBOARD IS ALREADY FINALIZED — KEEP AS-IS!
> - **Mobile & iPad / Tablet Dashboard (`< 1024px`):** We have **already designed, tested, and approved** the mobile and iPad / tablet pages for the dashboard (`src/components/dashboard/*`). **KEEP THEM 100% AS-IS.** Do NOT overwrite, delete, break, or modify the existing mobile and iPad dashboard components.
> - **Desktop & Laptops Only (`≥ 1024px` / `lg:` breakpoint):** Apply the new quiet-luxury, multi-chart redesign from `design-previews/dashboard-desktop.html` **strictly and exclusively to desktop and laptop viewports (`min-width: 1024px`)**.
> - **Project-Wide Non-Dashboard Pages:** For all other pages (Auth, Onboarding, Billing POS, Inventory, Customers, Suppliers, Reports, Settings), the new design system tokens (`#F8FAFC`, `#059669`, `#14532D`, `#84CC16`, `#E2E8F0`), button wrapping guardrails (`white-space: nowrap !important;`), and tabular numerals apply across all viewports. But for the **Dashboard route**, the mobile and iPad views are locked and preserved.

---

## 📑 TABLE OF CONTENTS
1. [Project Overview & Tech Stack](#1-project-overview--tech-stack)
2. [Global UI/UX Design System (Project-Wide)](#2-global-uiux-design-system-project-wide)
3. [All-Page Rollout Blueprint (Auth to Settings)](#3-all-page-rollout-blueprint-auth-to-settings)
4. [Dashboard Component Architecture & Device Separation](#4-dashboard-component-architecture--device-separation)
5. [Data Fetching & Server Logic (`page.tsx`)](#5-data-fetching--server-logic-pagetsx)
6. [Detailed Component Specifications & Behaviors](#6-detailed-component-specifications--behaviors)
   - [Topbar & Navigation](#61-topbar--global-controls)
   - [Greeting & Action Deck](#62-greeting--action-deck)
   - [Attention Alert Banner](#63-attention-alert-banner)
   - [4-Card KPI Ribbon with Sparklines](#64-standardized-4-card-kpi-ribbon)
   - [Multi-Chart Analytics Suite (Spline Area, Donut, Rush Hours)](#65-multi-chart-analytics-suite)
   - [Recent Sales Stream & Salt Margin Booster](#66-live-sales-stream--salt-margin-booster)
   - [Smart Operations Command Hub (Tabs 1–4)](#67-smart-operations-command-hub)
   - [1-Minute Cash Drawer Denomination Modal](#68-1-minute-cash-drawer-denomination-modal)
   - [Schedule H1 Statutory Audit Modal](#69-schedule-h1-statutory-audit-modal)
7. [Responsive Breakpoint Architecture & Device Scoping](#7-responsive-breakpoint-architecture--device-scoping)
8. [Final Execution Checklist](#8-final-execution-checklist)

---

## 1. Project Overview & Tech Stack

* **Product:** RxSync — Multi-tenant SaaS Pharmacy Operating System for Indian retail medical stores.
* **Core Framework:** Next.js 16 (App Router, TypeScript, `src/` directory).
* **UI & Styling:** React 19, Tailwind CSS v4, Base UI (shadcn fork built on Base UI, not Radix).
* **Database & Auth:** Supabase (Postgres with Row Level Security and multi-tenant isolation via `store_id`).
* **Icons:** Lucide React (`lucide-react`).
* **Charts:** Recharts or lightweight accessible SVG charting.
* **Date Handling:** `date-fns` with IST midnight timezone safeguards (`src/lib/date-utils.ts`).
* **Toasts & Feedback:** `sonner`.
* **Prototyped Preview:** `design-previews/dashboard-desktop.html`.

---

## 2. Global UI/UX Design System (Project-Wide)

Every single route in the project must use these exact CSS custom properties and guardrails.

### 2.1 Color Tokens (`src/app/globals.css`)
```css
:root {
  /* Canvas & Elevated Surfaces */
  --bg-canvas: #F8FAFC;          /* Clean slate neutral canvas (never pure white or beige) */
  --surface: #FFFFFF;            /* Pure white elevated cards, dialogs, drawers */
  --surface-subtle: #F1F5F9;     /* Table headers, secondary pills, tab strips */
  --surface-hover: #F8FAFC;      /* Hover state on list items & table rows */
  --border: #E2E8F0;             /* Hairline card & input borders */
  --border-subtle: #EDF2F7;      /* Interior divider rules */
  --border-focus: #10B981;       /* Active input focus ring */

  /* Pharmacy Primary Brand (Emerald & Forest) */
  --primary: #059669;            /* Primary action buttons, active icons, trend tags */
  --primary-hover: #047857;      /* Hover state for primary buttons */
  --primary-dark: #064E3B;       /* Brand lockup, high-contrast headings */
  --primary-light: #ECFDF5;      /* Soft badge pills & active nav background */
  --primary-text: #065F46;       /* Contrast text on emerald-light backgrounds */
  --primary-border: #A7F3D0;     /* Border for primary badges & active highlights */

  /* Typography Colors */
  --text-main: #0F172A;          /* Headings, main monetary figures */
  --text-secondary: #334155;     /* Body copy, table content, customer names */
  --text-muted: #64748B;         /* Secondary captions, subtitles, timestamps */
  --text-light: #94A3B8;         /* Micro-labels, keyboard shortcuts */

  /* Functional Status Accents */
  --accent-blue: #2563EB;        /* UPI payments, statutory info */
  --accent-blue-light: #EFF6FF;
  --accent-blue-border: #BFDBFE;

  --accent-amber: #D97706;       /* Udhaar / Khata, warnings, shortbook */
  --accent-amber-light: #FEF3C7;
  --accent-amber-border: #FDE68A;

  --accent-red: #DC2626;         /* Out of stock, critical loss, expiry alerts */
  --accent-red-light: #FEF2F2;
  --accent-red-border: #FECACA;

  /* Geometry & Elevation */
  --radius-sm: 6px;
  --radius-md: 10px;             /* Buttons, inputs, search bars */
  --radius-lg: 14px;             /* KPI metric cards */
  --radius-xl: 18px;             /* Analytics panels, large modals */
  --radius-pill: 9999px;
  --shadow-card: 0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.05);
  --shadow-hover: 0 8px 20px -3px rgba(15, 23, 42, 0.08);
  --shadow-modal: 0 25px 50px -12px rgba(15, 23, 42, 0.25);
}
```

### 2.2 Non-Negotiable UI Rules
1. **Zero Text Wrapping on Buttons (`white-space: nowrap !important;`):**
   ```css
   .btn, button, .action-pill {
     white-space: nowrap !important;
     flex-shrink: 0;
     min-width: max-content;
   }
   ```
   *Buttons must NEVER break into two lines under any circumstance or screen resolution.*
2. **Tabular Numerals (`font-variant-numeric: tabular-nums;`):**
   Apply `.tabular-nums` to all monetary figures (₹), bill totals, quantities, and percentages.
3. **Brand Component:**
   Use `<BrandLogo />` (`src/components/brand-logo.tsx`) pairing the official squircle icon (`Rx` in `#86EFAC` on `#064E3B`) with `RxSync` typography (`Rx` in `#064E3B`, `Sync` in `#84CC16`).
4. **Header Height:**
   Sticky topbars across all routes must remain at **56px height** with background `#FFFFFF` and border `#E2E8F0`.

---

## 3. All-Page Rollout Blueprint (Auth to Settings)

| Route / Module | Exact Visual & Functional Rules to Apply |
| :--- | :--- |
| **Auth (`/login`, `/register`, `/forgot-password`)** | Crisp slate canvas (`#F8FAFC`). Centered elevated card (`#FFFFFF`, border `#E2E8F0`, rounded `18px`). Emerald focus rings on form fields. Single-line action buttons with loading spinners. Standardized brand logo at card top. |
| **Store Onboarding (`/onboarding`)** | 3-step progress bar with emerald completion checkmarks. Step cards matching `#FFFFFF` elevation. Clean GSTIN & Drug License input masks with instant format validation. |
| **POS Billing Terminal (`/dashboard/billing/new`)** | Full-width fast keyboard terminal (`Ctrl+B`). Split Cash + UPI note counter. Loose tablets/strips toggle. Schedule H1 doctor quick-pills. Clear Khata credit limits. Single-line print and WhatsApp triggers. |
| **Inventory & Batches (`/dashboard/inventory`)** | Unified 52px table rows. Color-coded stock badges (Green in-stock, Amber low stock, Red out-of-stock). 1-click batch FEFO drawer. |
| **Customer Ledger & Khata (`/dashboard/customers`)** | Opening balance tags (`Dr/Cr`). WhatsApp reminder drawer with customizable Marathi/Hindi/English templates. Clear outstanding balance badges (`#FEF3C7` / `#92400E`). |
| **Suppliers & Purchases (`/dashboard/suppliers`, `/dashboard/purchases`)** | Atomic purchase bill entry matching distributor tax slabs. Supplier return debit notes. GSTR-2B reconciliation view. |
| **Finances & Reports (`/dashboard/reports`, `/daily-collection`, `/gross-profit`)** | Recharts area/donut visualizations matching the dashboard palette. Excel/PDF export buttons with zero wrapping. Day-end cash drawer settlement summary. |
| **Store Settings (`/dashboard/settings`)** | Tabbed settings cards (General, Print Templates, Tax/GST, Team Roles, WhatsApp Integration) adhering to `#FFFFFF` surfaces with `#E2E8F0` borders. |

---

## 4. Dashboard Component Architecture & Device Separation

### 4.1 Strict Device Boundary Architecture
To preserve the already-approved mobile and iPad / tablet dashboard while delivering the high-density quiet-luxury design for desktops and laptops, `src/app/dashboard/` must implement a **responsive viewport split**:

```tsx
// src/app/dashboard/page.tsx (or dashboard wrapper)
export default async function DashboardPage() {
  // 1. Fetch telemetry and queries on the server...

  return (
    <div className="w-full">
      {/* ========================================================================= */}
      {/* 💻 DESKTOP & LAPTOP EXPERIENCE (>= 1024px / lg and above)                 */}
      {/* Applies the new quiet-luxury multi-chart design system exclusively here   */}
      {/* ========================================================================= */}
      <div className="hidden lg:block">
        <DesktopDashboardClient {...serverData} />
      </div>

      {/* ========================================================================= */}
      {/* 📱 MOBILE & IPAD / TABLET EXPERIENCE (< 1024px / phones & iPads)          */}
      {/* PRESERVED AS-IS: DO NOT MODIFY, DELETE, OR REFACTOR EXISTING COMPONENTS!  */}
      {/* ========================================================================= */}
      <div className="block lg:hidden space-y-4">
        <DashboardHeader ... />
        <DashboardActionHub ... />
        <DashboardCounterCard ... />
        <DashboardKpiDeck ... />
        {storeId && hasSale ? <DashboardRefillStrip ... /> : null}
        <div className="grid grid-cols-1 gap-3.5">
          <DashboardTrendCard ... />
          <DashboardActivityStream ... />
        </div>
      </div>
    </div>
  );
}
```

### 4.2 Desktop Component File Tree (`≥ 1024px`)
Organize the new desktop components modularly:
```
src/app/dashboard/
├── page.tsx                           (Server Component: Data fetching, auth profile, Supabase queries)
├── desktop-dashboard-client.tsx       (Desktop Client: State, tabs, modals, interactive charts - lg+ only)
├── components/
│   ├── dashboard-topbar.tsx            (56px Sticky Topbar with store switcher, H1 pill, search, drawer trigger)
│   ├── greeting-action-deck.tsx        (Greeting, Add Medicine, Record Purchase, date badge)
│   ├── attention-strip.tsx             (Alert banner with 1-click tab triggers)
│   ├── kpi-ribbon.tsx                  (4-Card metrics with sparklines & sub-details)
│   ├── revenue-analytics-chart.tsx     (Interactive Area Spline + Column toggle with hover scrubber)
│   ├── payment-donut-chart.tsx         (Bento Donut ring with Cash/UPI/Udhaar reconciliation)
│   ├── hourly-rush-chart.tsx           (Hourly footfall column bars with OPD & Evening peak rush tags)
│   ├── recent-sales-stream.tsx         (Live invoice table with payment pills & WhatsApp print buttons)
│   ├── salt-margin-booster.tsx         (Contextual high-margin generic salt alternative tip)
│   ├── operations-hub.tsx              (Tabbed widget: Low Stock, Shortbook, Refills, Expiry Returns)
│   ├── cash-drawer-modal.tsx           (1-Minute Day Closing denomination note calculator)
│   └── h1-audit-modal.tsx              (Statutory Schedule H1 Form 67 audit register preview)
```
> **Note on Existing Components:** Keep all files in `src/components/dashboard/*` (`dashboard-header.tsx`, `dashboard-action-hub.tsx`, `dashboard-counter-card.tsx`, `dashboard-kpi-deck.tsx`, `dashboard-refill-strip.tsx`, `dashboard-trend-card.tsx`, `dashboard-activity-stream.tsx`, `bottom-sheet.tsx`, `dashboard-cash-settle-sheet.tsx`, `dashboard-held-bills-sheet.tsx`) intact for the mobile & iPad view!

---

## 5. Data Fetching & Server Logic (`page.tsx`)

`src/app/dashboard/page.tsx` runs on the server and queries Supabase in parallel:

```typescript
// Queries to run in Promise.all():
1. getCurrentProfile() -> store_id, full_name, role
2. supabase.from("v_low_stock").select("*") -> count & items with 0 stock
3. supabase.from("v_expiring_batches").select("*").lte("days_to_expiry", 30) -> 30-day FEFO alerts
4. supabase.from("v_expiring_batches").select("*").lte("days_to_expiry", 90).gt("days_to_expiry", 30) -> Supplier return window count
5. supabase.from("sales").select("*, customers(*), sale_items(*, medicines(*))").order("created_at", { ascending: false }).limit(5) -> Recent sales stream
6. supabase.from("customers").select("credit_balance").gt("credit_balance", 0) -> Sum of outstanding Udhaar
7. fetchSalesTrend30Days(storeId) -> 30-day historical daily totals for spline area chart
8. fetchHourlySalesDistribution(storeId) -> 9 AM to 10 PM counter bill counts
```

Pass the aggregated data to `<DashboardClient />`.

---

## 6. Detailed Component Specifications & Behaviors

### 6.1 Topbar & Global Controls (`dashboard-topbar.tsx`)
* **Dimensions:** `height: 56px`, `position: sticky; top: 0; z-index: 40; background: #FFFFFF; border-bottom: 1px solid #E2E8F0;`.
* **Left Side:**
  * **Store Branch Selector:** Displays `Kishor Medical` with a dropdown chevron.
  * **Live Status Pill:** Green heartbeat dot with text `Active`.
  * **Schedule H1 Audit Pill:** `<button className="h1-audit-pill" onClick={openH1Modal}>` displaying `🛡️ H1 Audit: 100% Ready` (collapses to `H1: 100%` on screens ≤ 1400px).
* **Right Side:**
  * **Search Bar:** Input with search icon, text `"Search inventory or bills..."`, and `Ctrl+K` badge. Width is 210px (collapses to 160px on laptop).
  * **Settle Drawer Button:** `<button className="btn btn-secondary topbar-btn-settle" onClick={openCashDrawerModal}>` displaying `📥 Settle Day Drawer` (collapses to `📥 Settle` on screens ≤ 1400px).
  * **Primary CTA:** `<Link href="/dashboard/billing/new" className="btn btn-primary">` displaying `<Plus />` icon, text `New sale`, and keyboard badge `Ctrl+B`.
* **Zero Collision Standard:** Secondary action buttons (`Add medicine`, `Record purchase`) are purposely NOT in the topbar; they reside in the Greeting Deck below. This leaves over 300px of breathing room on 1366px laptops.

### 6.2 Greeting & Action Deck (`greeting-action-deck.tsx`)
* **Left:** Salutation (`Good evening`), Heading (Owner name `Avadhut Dhafale`), Subtitle (*"Live counter sales, operational shortbook, and customer retention"*).
* **Right:**
  * `+ Add medicine` (opens existing `MedicineFormDialog`).
  * `Record purchase` (opens purchase stock-in drawer).
  * Date Badge: `Wed, Oct 21` with calendar icon (`rounded-md`, border `#E2E8F0`).

### 6.3 Attention Alert Banner (`attention-strip.tsx`)
* **Styling:** Background `#FFFBEB`, Border `#FDE68A`, Text `#92400E`.
* **Text:** Amber dot + *"Needs attention: 6 low stock items • 4 shortbook lost-sales • 3 chronic refills due"*.
* **1-Click Pill Buttons (Right Side):**
  * `View Shortbook (4)` -> Switches Operations Hub to Tab 2.
  * `View Refills (3)` -> Switches Operations Hub to Tab 3.
  * `Reorder Stock (6) →` -> Switches Operations Hub to Tab 1.

### 6.4 Standardized 4-Card KPI Ribbon (`kpi-ribbon.tsx`)
Grid: `grid-template-columns: repeat(4, 1fr); gap: 18px;`. Equal height and 20px padding:
1. **Today's Sales:** `₹48,250.00` (`tabular-nums font-extrabold text-2xl`). Trend: `+12.4% vs avg` in `#ECFDF5`. Sparkline: ascending green line. Subtext: `Completed sales booked today` • `38 bills`.
2. **Stock Attention:** `6 + 4` (6 low stock + 4 shortbook lost-sales). Trend: `Shortbook Active` in `#FEF3C7`. Subtext: `6 low stock • 4 lost sale requests` • `₹1,235 at risk`. Clickable: Jumps to Shortbook tab.
3. **FEFO / Return Window:** `0 (6 in 90d)`. Trend: `Safe 30d` in `#ECFDF5`. Subtext: `0 in 30d • 6 returnable to supplier` • `₹6,330 credit`. Clickable: Jumps to Supplier Returns tab.
4. **Outstanding Udhaar:** `₹5,480.00`. Trend: `5 Customers` in `#FEF3C7`. Subtext: `Customer balances awaiting collection` • `Remind →`.

### 6.5 Multi-Chart Analytics Suite
Arranged in a 2.2fr : 1fr grid:
1. **Revenue Analytics Chart (`revenue-analytics-chart.tsx`):**
   * Displays 30-day sales curve (**Peak:** `₹15,290.00` on Oct 15, **Total:** `₹27,438.00`, **Avg Ticket:** `₹722`).
   * Controls: Toggle `[Area Curve]` / `[Daily Columns]`, and filters `[7D]`, `[30D]`, `[90D]`.
   * Visual: SVG spline curve filled with emerald gradient (`#10B981` 32% to 0%).
   * Scrubber: Mousemove triggers dashed vertical cursor and floating tooltip card with Date, Amount in `#34D399`, and contextual counter note.
2. **Payment Mode Bento Donut (`payment-donut-chart.tsx`):**
   * SVG ring chart (`stroke-dasharray`, `stroke-dashoffset`):
     * Cash: `51.8%` (`#059669`) — `₹14,210`
     * UPI / QR: `37.9%` (`#2563EB`) — `₹10,390`
     * Udhaar / Credit: `10.3%` (`#D97706`) — `₹2,838`
   * Center Metric: `₹27.4k` with label `Total 30d`. Status badge: `100% Reconciled`.
3. **Hourly Rush Hours & Counter Traffic (`hourly-rush-chart.tsx`):**
   * 14 column bars for hours 9 AM to 10 PM.
   * Highlights morning OPD rush (10 AM – 12 PM) and evening clinic rush (6 PM – 8 PM) in vibrant emerald with hover tooltips (e.g., `7 PM: 24 bills`).

### 6.6 Live Sales Stream & Salt Margin Booster (`recent-sales-stream.tsx`)
* **Table Rows (from live database):**
  * *Walk-in customer* (17/10/26, 5:54 PM) — `Cash` — `₹1,000.00`
  * *Walk-in customer* (15/10/26, 9:51 PM) — `UPI` — `₹1,539.00`
  * *Walk-in customer* (15/10/26, 6:14 PM) — `UPI` — `₹4,160.00`
  * *Suraj Sonnar* (15/10/26, 7:15 PM) — `Udhaar` — `₹140.00` (Has `Khata` tag)
  * *Walk-in customer* (15/10/26, 7:15 PM) — `Cash` — `₹4,349.00`
* **Single-Line Row Actions:**
  * `💬 WhatsApp`: Generates invoice PDF link and opens WhatsApp share dialogue.
  * `🖨️ Print`: Triggers 3-inch thermal receipt print dialogue.
  * For Khata rows: `📲 Remind` (triggers instant WhatsApp payment reminder) and `📒 Ledger` (navigates to customer statement).
* **Salt Margin Booster Banner (`salt-margin-booster.tsx`):**
  * Placed at the table footer: *"💡 **Salt Margin Opportunity:** High demand for Pantoprazole 40mg today. Recommending in-stock Cipla Generic equivalent yields **58% counter margin** vs 14% on branded."*
  * Action: `View Salts` opening generic comparison drawer.

### 6.7 Smart Operations Command Hub (`operations-hub.tsx`)
A tabbed container housing 4 essential pharmacy workflows:
* **Tab 1: Low Stock Requisition:** Lists zero-stock items (*SIDDH MAKARDHWAJ VATI 10 TAB*, *OVOREX CAP 10\*10*, *H. Hingutrigunadhi Thailam Cap*, *H. Bala Thailam Cap*) with direct `+ Restock` buttons and `Consolidate PO →` action.
* **Tab 2: Digital Shortbook & Lost Sales:** Captures unstocked walk-in requests (*Augmentin 625 Duo*, *Glycomet GP2*, *Montair LC*, *Ecosprin AV 75/20*). Displays `Est. Lost Revenue: ₹1,235.00` with **`📲 WhatsApp PO to Distributor`** action.
* **Tab 3: Chronic Patient Refill Due in 48 Hours:** Tracks patients whose 30-day strips are ending (*Ramesh Patel - Telma 40/Glycomet, 3 days left*, *Sunita Verma - Thyronorm*, *Dr. Anil Joshi - Januvia*). Action: **`💬 Remind`** (sends localized Marathi/Hindi/English refill alert via WhatsApp).
* **Tab 4: Supplier Return Window (60–90 Days Expiry Shield):** Flags batches in the **60–90 days window** to recover 100% credit before distributor cutoff (*Mankind ₹3,200*, *Cipla ₹2,150*, *Sun Pharma ₹980*). Action: **`📄 Export Debit Notes`**.

### 6.8 1-Minute Cash Drawer Denomination Modal (`cash-drawer-modal.tsx`)
* **Trigger:** Click `📥 Settle Day Drawer` in topbar.
* **Inputs:** Denomination multipliers for `₹500`, `₹200`, `₹100`, `₹50`, `₹20`, and `Coins`.
* **Calculation:** Real-time JavaScript sum of physical cash vs software billed cash (`₹22,050.00`). Live variance indicator (`✅ ₹0.00 100% Match`). Action: `🔒 Lock Day & WhatsApp Summary`.

### 6.9 Schedule H1 Statutory Audit Modal (`h1-audit-modal.tsx`)
* **Trigger:** Click `🛡️ H1 Audit: 100% Ready` in topbar.
* **Functionality:** Complies with Government Drug & Cosmetics Act Form 67 requirements. Verifies that all Schedule H1 sales have Patient Phone, Prescribing Doctor Name, and Doctor Registration Number logged. Provides `🖨️ Download Statutory Register PDF`.

---

## 7. Responsive Breakpoint Architecture & Device Scoping

### 7.1 Strict Viewport Boundary Matrix
| Viewport / Device | Breakpoint Range | Target Design & Behavior |
| :--- | :--- | :--- |
| **Mobile Phones** | `< 768px` (`sm`) | **KEEP AS-IS (LOCKED):** Render the existing mobile touch components (`src/components/dashboard/*`, bottom sheets, touch action hub). **DO NOT MODIFY OR OVERWRITE.** |
| **iPad / Tablets** | `768px – 1023px` (`md`) | **KEEP AS-IS (LOCKED):** Render the existing iPad/tablet responsive dashboard cards (`src/components/dashboard/*`). **DO NOT MODIFY OR OVERWRITE.** |
| **Compact Laptops & 125% Windows Scaling** | `1024px – 1280px` (`lg`) | **NEW DESKTOP REDESIGN (TARGET):** Sidebar collapses to 64px icon rail (+192px canvas). Topbar items auto-collapse (`H1: 100%`, `📥 Settle`). Search narrows to 160px. |
| **Standard Laptops (1366×768)** | `1281px – 1440px` (`xl`) | **NEW DESKTOP REDESIGN (TARGET):** 56px sticky topbar with >300px breathing room. Secondary actions on Greeting Deck. 4 KPI cards. 2.2fr : 1fr chart split. |
| **Large Desktops & External Monitors** | `≥ 1441px` (`2xl`) | **NEW DESKTOP REDESIGN (TARGET):** Full-width expanded 256px sidebar, 4-card metric ribbon, full bento analytics suite, and 1.8fr : 1.3fr operations command hub. |

### 7.2 Desktop & Laptop Responsive Guardrails (`≥ 1024px`)
* **Standard Laptop (1201px – 1400px):**
  * Topbar padding drops to 20px, search input narrows to 175px.
  * Schedule H1 text collapses to `🛡️ H1: 100%`.
  * Settle button text collapses to `📥 Settle`.
* **Compact Laptop / 125% Zoom (1024px – 1200px):**
  * Sidebar automatically collapses to a 64px icon rail, giving **an extra 192px of canvas space**.
  * Topbar search width collapses to 160px.
  * KPI metric cards flex-shrink comfortably without any overflow.
* **Zero Button Text Wrapping:**
  * Every button and action badge on desktop/laptop must strictly enforce:
    ```css
    white-space: nowrap !important;
    flex-shrink: 0;
    min-width: max-content;
    ```

---

## 8. Final Execution Checklist

- [ ] Add the CSS tokens and utility classes (`.tabular-nums`, `.btn { white-space: nowrap !important; }`) to `src/app/globals.css`.
- [ ] **Device Separation Verification:** Ensure the existing mobile & iPad dashboard (`src/components/dashboard/*`) is preserved intact and wrapped in `<div className="block lg:hidden">` so it continues to render untouched on phones and tablets.
- [ ] **Desktop Implementation:** Ensure the new enterprise redesign from `design-previews/dashboard-desktop.html` is wrapped in `<div className="hidden lg:block">` and rendered strictly on screens `≥ 1024px`.
- [ ] Implement `src/app/dashboard/page.tsx` (server telemetry queries) and `src/app/dashboard/desktop-dashboard-client.tsx` (interactive UI).
- [ ] Build the 11 desktop subcomponents in `src/app/dashboard/components/`.
- [ ] Test that clicking tabs in the Operations Hub switches panels cleanly.
- [ ] Test the Cash Drawer denomination calculator modal.
- [ ] Test the Schedule H1 audit modal.
- [ ] Verify that no button text breaks into two lines across any viewport.
- [ ] Verify that screens at 1366×768 experience zero header overlap and zero horizontal scroll.
- [ ] Apply the color tokens and button standards across `/login`, `/onboarding`, `/billing`, `/inventory`, `/customers`, `/suppliers`, and `/reports`.
