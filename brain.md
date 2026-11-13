# RxSync Brain File 🧠

**Purpose:** Central knowledge base so the AI agent gets project context from *this one
file* instead of Glob/Grep/Explore sweeps or re-reading SPECS.md's full history every
prompt. This is a **current-state snapshot** — overwrite stale lines, don't append a log
here (that's what SPECS.md is for).

## Protocol (follow every prompt)
1. Read this whole file first, before any exploration.
2. Do the work using this file + targeted Read/Edit on the specific files involved. Don't
   re-run `ls`/Glob/Explore-agent sweeps to rediscover things already listed below —
   the **Full Project Structure** section is kept current for exactly this reason.
3. If a change makes a line here stale (new route/component/action/migration, new
   gotcha, status change), edit *this file* in the same turn — small diff, not a rewrite.
4. If a change is decision-worthy (the *why*, not just the *what*), also add one line to
   SPECS.md's Decision Log. Routine edits don't need a SPECS.md entry.
5. Keep this file's prose sections tight. The file tree can grow as the repo grows —
   that's the point, it replaces repeated directory exploration.

## What RxSync is
Multi-tenant SaaS pharmacy management for Indian medical stores. One platform admin
onboards store owners as tenants; shared Postgres schema, `store_id` + RLS isolation.

## Stack
- Next.js 16 (App Router, TS, `src/`) on Vercel · Supabase (Postgres/Auth/Storage) free tier
- Firebase JS SDK (client-only, `firebase/app` + `firebase/auth`) — Google Sign-In UX only
  (popup + credential), bridged into Supabase Auth via `signInWithIdToken` so `auth.users`
  stays the single identity source; no other Firebase product in use
- React 19 · Tailwind CSS v4 · shadcn/ui built on **Base UI, not Radix** (see gotchas)
- react-hook-form + zod · recharts · date-fns · next-intl (en/hi/mr, cookie-based) · sonner
- jspdf + html2canvas-pro (client-only, invoice-pdf.ts, dynamically `import()`-ed inside
  `generateInvoicePdfBlob` rather than statically at module top — same lazy-load convention as
  xlsx/papaparse in lib/import/, since invoice-share-dialog.tsx renders unconditionally on
  every customer-page bill row but "Share as PDF" is a rare action) — **-pro fork
  specifically**, not plain html2canvas: Tailwind v4's default palette renders as oklch(),
  which only the -pro fork can parse
- @zxing/browser + @zxing/library (camera barcode scanning, mobile-only, dynamically
  `import()`-ed inside barcode-scanner-dialog.tsx — see 2026-09-04 status note)
- Vercel AI SDK (`ai` + `@ai-sdk/react` + `@openrouter/ai-sdk-provider` + `@ai-sdk/google`) — in-app chatbot
  (`components/chat-widget.tsx` + `app/api/chat/route.ts`). Provider resilience: supports Google Generative AI direct
  (`gemini-2.0-flash` with 1,500 req/day free tier via `GOOGLE_GENERATIVE_AI_API_KEY` / `GEMINI_API_KEY`) with seamless fallback
  to OpenRouter (`OPEN_ROUTER_MODEL`). Counter-first UI: Web Speech API voice input (en-IN, hi-IN, mr-IN), Text-to-Speech (TTS)
  voice readout with continuous hands-free counter mode (Web Audio API sound chime + auto-restart listening loop for busy pharmacy packaging),
  desktop side-by-side docking / drawer mode (pinnable 440px right panel so bills & tables remain 100% visible, saved in `rxsync_chat_docked`),
  4-bar animated equalizer audio waveform indicator, global shortcuts `Alt+A` / `Ctrl+/` / `Esc`, expandable window sizing (compact
  380px vs wide 640px modal for batch tables and bills), header close (X) and reset controls, ambient breathing beacon pulse animation
  (`.chat-beacon` with smooth icon morph; clean circular launcher without redundant companion chip), floating slash commands popover (`/stock`, `/expiring`, `/today`,
  `/invoice`, `/udhaar`, `/supplier`, `/top`, `/help`), clean single-source prompt suggestions (deduplicated: no repetitive pills above input),
  thumbs up/down message feedback with toasts, rich markdown with clickable in-app router links (`/dashboard/...`), mini tables, inline code badges,
  actionable POS tool cards (1-click "Bill Item" from stock search, "Ledger & Settle" from customer udhaar, "Edit Bill" from invoice details),
  active page context awareness (auto-detects Sale ID on `/dashboard/sales/[id]/invoice`), role safeguards (staff restricted from store-wide revenue/sales),
  1-click WhatsApp invoice & balance sharing, IST midnight boundary fix (`src/lib/date-utils.ts`), hardened sales schema queries (`sale_number` & `payment_mode`),
  and hybrid offline pre-routing (0ms Server Actions for stock, balance, expiring, invoices, supplier payables, and top 30-day selling medicines).
- **Slate/emerald design system** (since 2026-10-21; tokens in `src/app/globals.css` :root/.dark, Inter font via `--font-inter`) — whole app incl. sidebar/header/menus/auth/landing. Never drift to shadcn defaults or reintroduce the old cream/sage hexes (#f7f1e6, #4b7355 …). Warm amber callouts use explicit `amber-*` classes (the `warning` token tints pinkish).
- Brand & Logo standardization: `src/components/brand-logo.tsx` (`<BrandLogo />`) is the single source of truth for the brand lockup across desktop/mobile sidebars, admin navigation, auth/onboarding shells, public landing headers/footers, and payment portals. It pairs the official squircle icon (`/icon.png`) with clean vector `RxSync` typography (`Rx` in deep forest `#14532d` / `dark:text-emerald-400`, `Sync` in vibrant lime `#84cc16`), eliminating empty header spaces and avoiding raster dark-mode inversion bugs. Browser tab favicon is strictly served via `src/app/icon.png` / `public/icon.png` / `public/favicon.ico` (cache-busted `?v=3`).
- Supabase project ref `epjayksrocvcafntrqdj`; migrations in `supabase/migrations/`
- Deactivated team members (2026-10-16): `private.current_store_id()`/`current_role()` return null when `profiles.is_active` is false (migration `20261016160000_deactivated_profiles_blocked_at_db.sql`, NOT yet applied live), `profiles_select` still allows own row; `toggleTeamMemberStatus` skips owner rows, bans/unbans the auth user, audit-logs add/deactivate/reactivate; nav hides Gross Profit when `!canViewPurchaseCost`.
- Shared drug catalog extras (2026-10-16): `scripts/load-company-catalog.cjs <cipla|mankind> [--apply]` loads manufacturer lists from `scripts/data/*.tsv` into `drug_reference_catalog` (source `web:cipla-generic-product-list` 339 rows, `pdf:mankind-prime-catalogue` 243 rows; undo = delete by source). Lookup only: stores pick them in Add Medicine, stock/batches still created per store. MRP is not stored (no column).
- Customer opening balances (2026-10-21): migration `20261021120000_customer_opening_balance.sql` (applied live) adds `customer_credit_transactions.is_opening` + `public.set_customer_opening_balances(jsonb)` (SECURITY DEFINER; owner/pharmacist/accountant; sets the FULL opening balance, writes only the delta as an 'adjustment' row, audit-logged; re-running is a no-op). Direct ledger insert policy now also requires `is_opening=false`. UI: 2-step Add Customer (`allowOpeningBalance` prop, customers page only), `customers/[id]/opening-balance-dialog.tsx`, bulk importer at `/dashboard/customers/import` (client parse via `lib/import/customer-import-fields.ts`, server `lib/actions/customer-import.ts` in 200-row chunks; match existing = name+phone). `lib/supabase/fetch-all.ts` pages past PostgREST's 1000-row cap (used on customers, billing picker, outstanding, dashboard credit sum, quick-payment list). Positive = customer owes, negative = advance held.
- Import batches + supplier mirror (2026-10-21): migration `20261021180000_import_batches_and_supplier_opening.sql` (applied live) adds `import_batches`, `import_batch_id` on customers/suppliers/ledger rows, `set_supplier_opening_balances`, `undo_customer_import`/`undo_supplier_import` (delete unused parties, reverse balances set by the batch), `import_batch_summaries`. Generic importer `components/party-import-client.tsx` serves `/dashboard/{customers,suppliers}/import` (paste-from-Excel, remembered mapping, Tally/Busy/Marg presets, Dr/Cr columns, near-duplicate warnings, fill-blanks, undo, recent imports); server `lib/actions/{customer,supplier}-import.ts` (real run needs client-generated `batchId`; check run doesn't). Summary screens `/dashboard/{customers,suppliers}/opening-balances` (`components/opening-balances-report.tsx`). Outstanding page has a WhatsApp `reminder-queue.tsx` (localStorage per day). Billing customer picker = `components/searchable-customer-select.tsx`. Customer ledger pages 50/page after reading all rows. Supplier sign: positive = store owes supplier.
  Gotchas: `id` columns are GENERATED ALWAYS, so never `upsert(..., {onConflict:"id"})` (fill-blanks uses per-row `update`); every new RPC needs `revoke … from public, anon`. Test: `npm run test:opening-actions` (real DB, throwaway store/user, cleans up). hi/mr text for these screens is machine-written, needs native review.
- Dashboard home + POS billing redesign, rack location, split payment, cash round-off (2026-10-22):
  * Dashboard (`app/dashboard/page.tsx`, server) renders `components/dashboard/*` (header pill opens the mobile "More" menu via window event `OPEN_MENU_EVENT` exported from `dashboard-nav.tsx`; action hub + held-bills sheet read `rxsync_held_bills:<storeId>` from localStorage; counter card + cash-tally sheet (a counting aid, saves nothing); KPI deck; trend card; activity stream with WhatsApp/Repeat/Settle; refills strip + margin chip stream in via Suspense). Totals use `lib/dashboard-counter.ts` + `lib/payment-split.ts`. Billing opens `?resume=<heldId>` / `?repeat=<saleId>`. `lib/refill-loader.ts` is shared by Refills page + dashboard strip.
  * Billing (`billing/billing-client.tsx`) is now 3 zones with `billing/components/*` (cart-item-row strip/loose switch is UI-only: quantities stay in base units; batch-switcher-sheet; schedule-h1-doctor-strip fills doctor + a prescription note because the server needs a non-empty `prescription_note` for Rx bills; payment-mode-deck; pos-sticky-dock (phones); sale-success-sheet). Client total now rounds each line like the DB (`round2` per line incl. line discount) so the cash round-off can't flip by a rupee.
  * Migration `20261022100000_medicine_rack_location.sql`: `medicines.rack_location` (<=40 chars), shown in billing search/cart/batch sheet, inventory list/search/CSV, form, Excel import (aliases rack/shelf/location/bin).
  * Migration `20261022120000_split_payment_and_round_off.sql`: `sales.cash_portion` (cash part of a UPI split; mode stays 'upi') and `sales.round_off` (total = taxable + GST + round_off; cash only; taxable/GST untouched). `create_sale` gained `p_cash_portion`, `p_round_cash` (old 10-arg signature dropped). Trigger `sales_split_round_guard` clears a split when mode/amount changes and resets round_off when the total is recalculated (so Edit Bill / Edit Payment need no change); `private.guard_sales_money_columns` now also blocks direct API edits of both. Every collections view must use `lib/payment-split.ts` (`collectedByMode`, `paymentModeLabel`, `splitBucket`); the daily e-mail report still groups by bill mode (a split bill counts under UPI).
  * Tests (all clean up after themselves): `npm run test:split-roundoff` (DB, rolled back), `test:checkout-split` (real checkout action as a signed-in user), `test:dashboard-counter`, `test:billing-helpers`, `test:opening-actions`.
  * Gotcha: a killed `tsc` prints nothing, which looks like "clean": always redirect to a log and `echo $?` (low-memory machine). whole-project `eslint` has ~47 real pre-existing errors (see Checks & tooling below), not just two files.
- Dashboard Desktop Redesign (2026-10-21): Standardized high-end SaaS desktop layout prototyped in `design-previews/dashboard-desktop.html`. Aligns with live store options (Daily Counter, Contacts & Partners, Finances & Accounting), implements strict enterprise UI/UX standards (neutral slate canvas, 4-card metric strip with sparklines, multi-chart analytics suite with interactive area spline, bento donut, and hourly rush columns), smart market enhancements (Digital Shortbook & lost sales capture, 48h Chronic Refills WhatsApp ping, 60–90d Supplier Return Window for 100% debit notes, 1-Minute Day Closing Cash Denomination modal, Schedule H1 statutory audit modal, and generic Salt Margin booster), optimized 56px responsive header with secondary actions in greeting deck for zero overlap on 1366px/1280px laptops, and enforces strict zero-line-break button formatting (`white-space: nowrap !important; flex-shrink: 0;`). **Device Scope Boundary:** The mobile & iPad dashboard (`src/components/dashboard/*`) is already finalized and kept 100% intact as-is (`block lg:hidden`); this new redesign is gated strictly to desktops and laptops (`hidden lg:block`, `≥ 1024px`). Global quiet-luxury design tokens apply across all other pages (login to logout). Complete all-in-one engineering prompt documented in `CLAUDE_TASK_DASHBOARD_AND_DESIGN_SYSTEM.md`.
  * **Built (2026-10-21):** `app/dashboard/page.tsx` renders BOTH views (CSS picks one; shared rows are read once): desktop `hidden lg:block` → `desktop-dashboard-client.tsx` + `app/dashboard/components/*` (greeting deck, attention strip, KPI ribbon, revenue chart 7/30/90D, payment donut, hourly rush, sales table, operations hub with Low stock / Refills / Return window tabs, cash-drawer dialog, Rx-register dialog); phones/tablets `lg:hidden` keep the original `components/dashboard/*` layout plus two phone-only additions (`dashboard-smart-strip.tsx` Rx-register + return-window chips, `dashboard-insights-card.tsx` payment bar + rush hours). **Keep the two designs in separate files — don't merge them.** Pure maths in `lib/dashboard-desktop.ts` (`npm run test:dashboard-desktop`).
  * **Theme:** the palette is now the app's BASE tokens (no `.rx-theme` scope any more). Sidebar = white with light-emerald active item + live badges (`lib/actions/nav-badges.ts`, fetched client-side after paint). On phones the shared top bar collapses on the dashboard home (CSS `body:has([data-dashboard-home])` in globals.css) so there is one greeting row, not two.
  * **Dynamic & Smart AppHeader (2026-11-02):** Transformed sticky top header into a high-utility counter hub (`AppHeader` in `components/app-header.tsx`). Added:
    - `HeaderStorePill`: interactive popover showing store name, user role, plan tier, and quick shortcuts to Store Settings (`/dashboard/settings`), Licences & Registers (`/dashboard/compliance`), and Daily Digest (`/dashboard/digest`).
    - `HeaderNewBillButton`: 1-click POS launcher with `Alt+N` / `F2` shortcut for instant billing from anywhere.
    - `HeaderHeldBills`: real-time parked cart counter listening to `useHeldBills(storeId)` in localStorage; shows `⏸️ X Held` with 1-click `DashboardHeldBillsSheet` to resume suspended customer sales immediately.
    - `HeaderAlerts`: notification bell with live amber badge count summarizing low-stock, pending cheques, open orders, and promises with direct resolution links.
    - `HeaderLiveTime`: live ticking digital clock in Indian Standard Time (IST • UTC+5:30) with real-time online/offline cloud sync status indicator.
    - `GlobalSearchButton`: refined command palette search pill with `Ctrl K` badge.
  * **Phone menu (2026-10-22):** hamburger (`components/mobile-menu-button.tsx`, in `AppHeader`, beside the avatar, `sm:hidden`) dispatches `OPEN_MENU_EVENT`; `dashboard-nav.tsx` owns a right-hand Sheet (store/user header, "RxSync Assistant" entry that fires `OPEN_ASSISTANT_EVENT`, grouped sections with badges + expandable Billing/Customers/Suppliers, Settings, pinned Sign out). Bottom bar is now 4 tabs (Dashboard, Billing, Inventory, Customers); the old "More" tab and the phone header's assistant icon are gone (assistant lives in the menu; tablets keep the header shortcut).
  * **Admin menu (2026-10-22):** below md the header hamburger (`MobileMenuButton below="md"`, `AppHeader menuBelow="md"` in `admin/layout.tsx`) opens `AdminMobileNav` in `admin/admin-sidebar.tsx` (right-hand drawer, grouped sections, feedback/error badges, pinned sign-out); the old horizontal chip strip is gone; md+ keeps the sidebar. `OPEN_MENU_EVENT` lives in `lib/menu-events.ts` (dashboard-nav re-exports it). Admin overview grids go 4-wide only at xl; stores table on phones folds plan/status under the name. QA gotchas: a throwaway platform_admin needs `set local session_replication_role = replica` to insert/delete its profile (good-standing trigger), and its logins write `audit_logs` rows to delete afterwards.
  * **Night build 1 (2026-10-22), all browser-verified + unit/RLS tested:**
    - **Insights** `/dashboard/insights` (hub generated from each folder's meta.json by `scripts/gen-insights-registry.cjs`): dead-stock (excludes anything sold in the window), abc, valuation, expiry-markdown, profit-loss, margins, doctors, expense-trends. Pure maths in `lib/{stock-insights,profit-loss,margins,doctors,expense-trends,ageing,month-utils}.ts`. Cost-based views gated by `canViewPurchaseCost`.
    - **Outstanding ageing** on `/dashboard/outstanding` (FIFO payments vs credit sales, buckets 0-30/31-60/61-90/90+, defaulters sort).
    - **Orders** `/dashboard/orders` (migration `20261022132000_orders`: shortbook_entries, purchase_orders, purchase_order_items): shortbook + notify-when-available, smart reorder (`lib/reorder.ts`, lead 7 + safety 3 days), purchase orders (draft/sent/partial/received, receive dialog does NOT touch stock). `ShortbookQuickAdd` is mounted in billing's no-result dropdown (controlled, `hideTrigger`).
    - **Compliance** `/dashboard/compliance` (migration `20261022131000_compliance`: medicines.drug_schedule + pharmacist_duty_log, store_licences, fridge_temperature_log, disposal_register): schedule H/H1/X register, pharmacist duty, narcotics, licences (dashboard reminder card), fridge log, disposal (informational only). Nav entries Orders/Insights/Compliance added.
    - **Tooling:** `scripts/apply-migration.cjs` (additive-only guard, records in schema_migrations), `scripts/qa/store.cjs up|down|down-all` (throwaway QA store; wipes any table with store_id), `scripts/merge-i18n-staging.cjs`. Platform-admin QA users need `set local session_replication_role = replica` for profile insert/delete. New `npm run test:*` for each pure-logic module.
  * **Night build 2 (2026-10-22), browser-verified on a prod build + unit/RLS/live-DB tested:**
    - **Accounts** `/dashboard/accounts` (migration `20261022140000_accounts`: cash_book_days with a lock trigger, post_dated_cheques, suppliers.credit_days): cash book (expected cash recomputed server-side, save/lock, owner unlock), cheques tracker, GST working-paper export (sales/purchase CSV + rate summary, not a filed return), payables with credit days. Staff are redirected away.
    - **Customers+** (migration `20261022141000_customers_plus`: customers.date_of_birth/allergies/conditions/profile_notes, customer_promises, health_service_log): health profile in the customer dialog, amber allergy alert in billing (`lib/customer-alerts.ts`), promise-to-pay card + `/customers/promises`, statement share (wa.me text), birthdays, feedback requests, health services; chip strip `customers-plus-nav.tsx`.
    - **Owner tools** (migration `20261022142000_owner_tools`: store_targets): global search (Ctrl/Cmd+K, '/', header button; `lib/actions/global-search.ts`), `/dashboard/digest` (today vs same weekday last week, "Needs review" anomalies: bill discount % = discount/(total+discount), item-level discounts via sale_items.discount_percent, cancelled/edited bills, day-close variance), store health score, monthly target, owner-only `/dashboard/backup` (.xlsx export route). Dashboard shows one slim `BusinessPulse` card (target + health) after the charts (desktop only).
    - **Nav:** groups Counter / Contacts / Finance (+Accounts) / "Insights & tools" (Digest, Insights, Compliance, Backup owner-only); sub-menu items use `isChildActive` (own page or numeric record page). Phone UI: reports page = 2x2 stats + compact "Report" picker; inventory header 2x2; settings needs-attention marker is an amber alert icon, not a dot; dashboard greeting keeps a 9.5rem gutter for the 3-button header cluster.
    - **Another tool edits this repo too** (the owner also runs another AI IDE): `components/scroll-to-top.tsx` (+mount in layout.tsx), attention-strip now also shows for refills/return window, smart-strip layout tweaks. Don't revert those; check `git diff` before assuming a change was yours.
    - **Review fixes (2026-10-22):** features now link: a purchase closes matching shortbook entries, a customer payment marks pending promises kept, nav badges show open shortbook / cheques due / promises due (refreshed at most once a minute). Reversed udhaar payments net out of cash book + digest (`type='adjustment'` with `reversal_of`). P&L / margins / ABC scale lines by `billFactor` (invoice discount is not on the line rows). GST summary is net of credit notes; narcotics balance nets sale returns. `/` shortcut is left to billing there. Migration `20261022150000_hardening` (anon revoke, same-store link guards for orders, immutable `created_by`) is written but must be applied by the owner.
    - **Onboarding (2026-10-27):** live data showed new stores stall right after loading medicines (a store with 156 priced medicines and 0 stock can never bill). Added `/dashboard/inventory/opening-stock` (one sheet: qty / MRP / cost / expiry month per medicine, "expiry for all", draft kept in localStorage, fixed save bar; server action `addOpeningStock` in `lib/actions/opening-stock.ts` re-validates, skips medicines that already have stock so it is idempotent, uses the `adjust_stock` RPC with reason `opening_stock`; pure rules in `lib/opening-stock.ts` + `scripts/test-opening-stock.cjs`). Inventory page shows a banner for stores with no sale yet and unstocked medicines; dashboard setup checklist now has a progress bar, offers opening stock first once medicines exist, and "Skip" only pauses it for 3 days (cookie). No starter medicine list on purpose: the `1mg` catalog source is 351 random brands, not a vetted "common medicines" list. Admin side already existed: `/admin/health` (setup steps per new store + WhatsApp nudge).
    - **Retention (2026-10-27):** the daily summary e-mail already exists and works (pg_cron every 15 min -> `/api/cron/daily-summary`, per-store `store_email_settings`, `daily_summary_runs`; live check: scheduler connected, 6 sent / 80 skipped for no sales). Stores 2, 39, 51 have `admin_paused = true` (admin's choice; left alone). Added "This month with RxSync" on `/dashboard/digest`: `lib/month-review.ts` (pure: IST month window, compares with the SAME stretch of last month, udhaar collected net of reversal rows) + `lib/month-review-data.ts` (loader, throws on read failure so the card is simply left out) + `components/month-review-card.tsx`; `scripts/test-month-review.cjs`. `MetricCard` got an opt-in `hintOnMobile` (hints are hidden below sm by default).
    - **Landing WhatsApp (2026-10-27):** `landing-page.tsx` uses `SUPPORT_WHATSAPP_NUMBER` (no second copy of the number). Entry points: hero soft link (demo message), pricing + FAQ "Ask us on WhatsApp", footer number, green icon in the phone bottom bar, desktop-only floating pill (`lg:`; `bottom-5 right-6`, 16px under the scroll-to-top button; label only on hover/focus). Every link pre-fills a message in the visitor's language (`wa` block in `landing-copy.ts`, en/hi/mr). Browser-checked at 360/768/1024/1366/1920: no overflow, no overlap.
    - **Signup/onboarding polish (2026-10-27):** owner phone is now REQUIRED at signup and Google first-time setup (`requiredPhoneSchema` in `lib/validators.ts`: `phoneRequired` vs `invalidPhone`; the optional `phoneSchema` used by customers/settings/admin is unchanged). Reason: Admin > Store Health's WhatsApp nudge needs it (2 of 11 stores had none). Existing stores are not forced to add one. Dashboard setup checklist step 1 now offers Import (primary), Add by hand, and "Set it up for me (WhatsApp)" (pre-filled wa.me message with the store name), plus a plain "Your free trial: N days left" line (from `getSubscriptionDisplay`). `scripts/test-required-phone.cjs`.
    - **Trial clock + install prompt (2026-10-27):** the 14-day free trial now counts from the store's FIRST BILL, but never from later than day 7 after signup (`lib/trial-clock.ts`, pure + `scripts/test-trial-clock.cjs`). `checkout()` runs `startTrialClockOnFirstBill` (`lib/trial-first-bill.ts`) via `after()` with the service-role client (the stores guard trigger only lets `service_role` / platform admins change `trial_ends_at`); it only moves the end LATER, never revives an expired trial, is compare-and-set, uses the first bill's own timestamp (so repeats are no-ops) and writes audit action `trial.clock_started_on_first_bill`. Verified against the live DB in a throwaway store. `components/install-prompt.tsx` (mounted in `dashboard/layout.tsx`): inline banner for touch devices on a returning day (visit days kept in localStorage), real Install button where the browser fires `beforeinstallprompt`, Add-to-Home-Screen text on iPhone Safari, "Not now" hides it 14 days; on the phone dashboard home it is pushed below the floating header buttons (`[data-install-banner]` rule in globals.css). Login, signup and first-time setup headers now carry the WhatsApp support link too.
    - **Welcome email (2026-10-28):** one email per new owner (en/hi/mr, same layout as the other mails): 3 first steps, the trial rule in plain words, "Open RxSync" + "Set it up for me (WhatsApp)" buttons, support line. Content is pure (`lib/welcome-email-content.ts`); the send-once rules are in `lib/welcome-email-core.ts` with injected `send`/`admin` (so `scripts/test-welcome-email.cjs` never mails anyone); `lib/welcome-email.ts` is the server wrapper. Sent via `after()` from `verifyEmailCode` (password signup) and `completeOnboarding` (Google). Guards: once per store (checks `email_send_log` kind `welcome`, ok), only for a store created in the last 14 days, never throws. Shows in Admin > Emails as "Welcome" (not previewable/resendable from there). Hindi/Marathi text is machine-written.
    - **Desktop Registration & Onboarding Corporate Redesign (2026-11-06):** Replaced cartoon character motion graphics with a high-standard corporate B2B enterprise showcase (`RegistrationMotionArt` in `components/auth/registration-motion-art.tsx`, `lg:col-span-7`) alongside the refined form card (`lg:col-span-5`) across `/onboarding` (`OnboardingView`) and `/signup` (`SignupView`). Features:
      * Live POS Counter Terminal mockup: Displays real-time medicine billing lines (Augmentin 625 Duo, Pan-D, Dolo 650 with batch codes & FEFO expiry), dynamically rendering typed store name and cashier name live.
      * 3 Enterprise value pillars: 0.3s Quick Billing (barcodes & UPI soundbox), FEFO Expiry Shield (automated alerts 60-90 days before expiry), and 100% Statutory Ready (Schedule H/H1 registers & GSTR-1 working papers).
      * Verified pharmacy proprietor social proof quote and data security badges (Supabase RLS tenant isolation & automated daily backups).
      * Friction reduction: Dropped redundant "Confirm Password" input (single password with show/hide toggle + `PasswordStrengthIndicator`), made `confirmPassword` optional on the server (`lib/actions/signup.ts`).
      * Indian mobile input: Added `+91 🇮🇳` prefix badge with 5-5 auto-spacing format.
      * Counter assistance: Added Marg/Busy/Excel migration reassurance badge and WhatsApp counter setup link.
    - **First-run onboarding + signup fixes (2026-10-28):** a store that has NEVER billed sees a focused welcome (`dashboard/page.tsx` early return: greeting with name + store, the 3 steps all described, progress, trial line, Import / Add / "Set it up for me"), not empty charts; phones get the collapsed home header (`DashboardHeader`) so the title is not squeezed. "Skip for now" is remembered PER STORE (`rxsync_skip_onboarding_<storeId>`, 3 days); the old browser-wide cookie is ignored (it hid the checklist for every later store in that browser). `proxy.ts`: for an "already signed in" visitor on login/signup it now asks the server (`getUser`) whether the user still exists; a deleted account's still-valid token used to bounce "Start free trial" to the home page forever, now the stale session is cleared and the page shows. Welcome email rewritten warm (welcome -> one small goal -> easy path -> personal WhatsApp help -> sign-off). Google button showed two spinners (Button `loading` + its own icon): fixed.
    - **Not built yet:** billing/purchasing extras (customer price tiers, estimates, coupons, supplier scorecard...), offline billing, multi-branch, home delivery, anything needing paid APIs/hardware. hi/mr strings for all new screens are machine-written.
  * **Chart animations:** `lib/use-in-view.ts` + `.rx-*` keyframes in globals.css (draw-on-scroll line with pulsing glow end dot, donut sweep, rush/column bars grow, sparkline draw; all off under prefers-reduced-motion). Revenue chart measures its width (exact px, no stretching) and uses a monotone cubic curve so it never dips below zero. Unlayered CSS beats Tailwind classes: touch-target rules in globals.css live in `@layer base`.
  * **Announcements:** `announcement-banner.tsx` uses amber/blue/emerald/red tokens with dark mode, accessible dismiss, dismissals remembered per id in localStorage (`rxsync_dismissed_announcements`). QA gotcha: test announcements must use `audience='stores'` + `target_store_ids` — the DB is the live one.
  * **Not built (no data behind them):** shortbook / lost-sales tab (no table), salt-margin booster (no salt/margin data), topbar clone (layout's `AppHeader` stays), auto-collapsing sidebar. The "H1 audit" is an **Rx register check** (Rx bills in 90 days with doctor name + reg no) because no Schedule H1 flag exists on medicines. `loadRefillLinesCached` (React `cache`) lets both views share one refill read. Dashboard now reads 90 days of sales (was 30) + Rx bills + 31–90d expiry rows. hi/mr strings for `DashboardDesktop` are machine-written.
  * **Dashboard UI/UX & Usability audit fixes (2026-10-22):**
    - **Attention strip (`attention-strip.tsx`):** fixed suppression bug where 0 low-stock and 0 30-day expiring items suppressed the entire strip even when chronic refills or 31–90d return window opportunities were active.
    - **Greeting action deck (`greeting-action-deck.tsx`):** added `storeId` prop and mounted `DashboardHeldBillsSheet` with amber counter pill so parked counter bills can be resumed from desktop; switched icon to `ShieldAlert` when `rxGood` is false.
    - **KPI ribbon (`kpi-ribbon.tsx`):** guarded card titles with `min-w-0`, `truncate`, and `shrink-0` on badges to prevent wrapping/overflow across languages; linked "Today's sales" to `/dashboard/daily-collection`. Enhanced with smart, logical micro-animations: staggered upward card entrance (`rx-card rx-play` with 80ms delays), zero-dependency count-up number interpolation (`AnimatedNumber` using cubic ease-out for both integer counts and currency values), animated status pills with live status indicator dots (calm emerald steady dot for healthy, amber pulse for warning/reorder, red pulse for urgent expiry), sparkline path draw with stationary in-place blinking arrival dot and halo locked at line end (`rx-spark-dot` + `rx-spark-halo`, replacing `animate-ping` which flowed ahead due to SVG origin), and interactive card hover lifts (`hover:-translate-y-1 hover:shadow-lg`) with action arrow nudging (`group-hover:translate-x-1`). All animations respect `prefers-reduced-motion`.
    - **Bento grid layout (`desktop-dashboard-client.tsx`):** lowered lower bento container breakpoint from `@[64rem]` to `@[56rem]` so standard 1280px displays (~63rem container) preserve the side-by-side bento layout rather than collapsing into single-column stack.
    - **Recent sales stream (`recent-sales-stream.tsx`):** added 1-click "Repeat Bill" button (`/dashboard/billing?repeat=${row.id}`), items preview (`itemsText`), and fixed ledger shortcut to allow khata settlement whenever `customer.credit_balance > 0` regardless of current bill due. Replaced `text-warning` with design token `text-amber-800 dark:text-amber-300`.
    - **Chart tooltips & accessibility (`revenue-analytics-chart.tsx`, `hourly-rush-chart.tsx`):** replaced inverted white popovers in dark mode with dark-slate bordered cards (`bg-slate-900 border-slate-800 dark:bg-slate-800 dark:border-slate-700`) and emerald highlights; hourly rush bars support keyboard tab focus (`tabIndex={0}`, `focus-visible:ring-2`) and centered tooltips (`left-1/2 -translate-x-1/2`).
    - **Mobile & tablet parity (`page.tsx`, `dashboard-smart-strip.tsx`):** mounted `<LicenceReminderCard />` on mobile (`lg:hidden`); adjusted trend/activity stream grid to `md:grid-cols-2` for tablets; updated `DashboardSmartStrip` to conditionally layout 1-col or 2-col to eliminate empty placeholder `<div>`.
    - **Translations & Dialogs (`h1-audit-modal.tsx`, `cash-drawer-modal.tsx`, `messages/*.json`):** added compliance register deep link (`openCompliance` in en, hi, mr); added drawer "Clear counts" action and standardized amber token usage.
    - **Scroll To Top (`components/scroll-to-top.tsx`):** global unobtrusive floating action button for long-height pages. Mounted in root layout (`app/layout.tsx`). Detects both `window` and `<main>` container scroll (> 280px threshold); includes an SVG scroll-depth progress ring (0–100%) in `text-primary`. Responsive offsets: on mobile phones sits above the bottom nav/dock (`bottom-[4.75rem]`, `bottom-[8rem]` in POS), on iPad/tablets sits in the lower corner (`bottom-6`), and on desktop with mouse sits stacked directly above the chat assistant launcher (`bottom-[5.25rem]`). Smoothly glides left alongside content when chat assistant is docked via `body.rx-chat-docked [data-scroll-to-top]`. Accessible with hover/focus states, print-hidden, and i18n label (`Common.scrollToTop` in en/hi/mr).
    - **Empty state alignment & spacing (2026-10-28):** unified empty state heights, alignment, and vertical centering across desktop dashboard widgets: (1) `desktop-dashboard-client.tsx` switched lower bento row to `items-stretch`, giving `RecentSalesStream` and `OperationsHub` matching equal heights and centered empty content (`flex-1 items-center justify-center p-8`); (2) `BusinessPulse` removed bottom-glued `justify-between` on empty monthly target so "No target set" is vertically centered alongside Store Health; (3) `PaymentDonutChart` empty container vertically centered (`flex-1 justify-center`); (4) `HourlyRushChart` hides peak/standard legend when total is 0 with balanced `py-8` spacing; (5) `RevenueAnalyticsChart` suppresses flat 0-line SVG stroke when sales are 0 with cleanly centered empty text.
    - **Usability P1 fixes (2026-10-28):** (1) Resolved billing shortcut collision: `chat-widget.tsx` remapped from `Alt+C` to `Alt+A` (with badge & locale string update in en/hi/mr), leaving `Alt+C` unhindered for Customer selection in `billing-client.tsx`; (2) Enabled phone-number search alongside customer name on `/dashboard/customers` (`customers/page.tsx` using sanitized PostgREST `.or(...)`) and on `/dashboard/outstanding` (`client.tsx` filtering both party and supplier phone numbers).
- Customer-facing contact email is **`support.rxsync@gmail.com`** (dedicated account,
  not Suraj's personal one) — used in every `mailto:` link across the app (trial-ended,
  account-suspended, terms, privacy, subscription upgrade CTAs). Use this
  for any new contact link; don't reintroduce a personal address. The same mailbox now
  *sends* the verification and password-reset code emails: the app itself connects to Gmail
  SMTP with a Gmail App Password (`src/lib/email.ts`, nodemailer) — Supabase's own SMTP/email
  templates are **not** used and need no configuration. Env var: `GMAIL_APP_PASSWORD`
  (the local `.env` uses lowercase `gmail_app_password`; code reads both, but Vercel env
  names are case-sensitive so use the uppercase one there); optional `GMAIL_SMTP_USER`.
  Gmail's cap is roughly 500 emails/day.

## Standing conventions (don't re-decide these)
- **Checks & tooling (2026-11-12):** `npm run db:status` (repo migrations vs live `schema_migrations`, read-only), `npm run check:integrity` (read-only live-data report: balance vs ledger, negative stock, duplicate sale numbers, price above batch MRP, stranded inactive stock, leftover QA stores), `npm run test:pure` (all 27 DB-free test files; the 6 DB ones are listed in `scripts/run-pure-tests.cjs`). `.github/workflows/ci.yml` runs `tsc` + `test:pure` on push/PR with no secrets (first GitHub run not yet seen). Integrity run 2026-11-12: FIXED the same day (owner-approved): QA store 329 torn down; customer 20 (store 51) ledger corrected by an offsetting +135.36 row (balance stays -100); inactive medicines 80 (store 39) and 794 (store 137) reactivated; all audit-logged. 827 (store 137) was FIXED 2026-11-13: price 672.80 -> 493.00 (its only batch MRP; audit-logged). 791 (store 137) and 409 (store 39) were DELETED 2026-11-13 on the owner's say-so (stores 137/39 are test stores): each with its batches and purchase lines (791 also a stock adjustment); audit-logged `medicine.deleted_test_data`; a row backup was saved locally only. Parent purchases 124, 91 and 68 were then CORRECTED (2026-11-13): each header total/subtotal/GST reduced by exactly the removed line (not recomputed from lines, because 7 of 37 purchases already carry an invoice-level adjustment), plus a documented supplier-ledger `adjustment` of minus the line amount so supplier balances match (net of a SECOND correction the same day, because the first one subtracted the full line total instead of the scheme-adjusted value: 68: -542.38, 91: -861.19, 124: -296.99; amount_paid left as is, so paid now exceeds total on 68 and 124). Audit action `purchase.totals_corrected_after_line_removal`; old headers saved locally only. `check:integrity` now also scans every foreign key for orphaned rows and found ONE leftover on 2026-11-13: purchase_items 625 (its purchase, medicine and batch were gone; created 2026-10-21 by an old QA test-store teardown that skips FK checks). It was deleted with the owner's OK (local backup only); all checks are now clean. `scripts/qa/store.cjs` teardown now also deletes purchase_items / purchase_return_items / sale_return_items of the wiped store (it used to leave them behind). Lint (2026-11-13): `npx eslint` has 0 errors (95 warnings are left alone) and CI runs `npx eslint --quiet`. `.qa/**` is ignored. Form-state `fields` is `Record<string,string>` built with `formFields(formData)` from `lib/utils.ts` (never `Object.fromEntries(formData)`). Report rows use `SaleItemRow` in `lib/actions/reports.ts`. Six deliberate exemptions carry `eslint-disable-next-line ... -- reason` (5x `react-hooks/set-state-in-effect`: kpi-ribbon, preferences-form, header-live, scroll-to-top, theme-provider; 1x `react-hooks/purity`: expense-form-dialog default time). Fonts are self-hosted (`src/fonts/*.woff2` via `next/font/local`, SIL OFL) because `next/font/google` intermittently failed Vercel builds.
- **Purchase header formula (found 2026-11-13, matters for any purchase maths):** from purchases created on/after 2026-08-07 the stored `purchases.total` = `sum(line_total * (1 - scheme_percent/100))` (36 of 37 checked purchases match exactly; subtotal/GST are the per-line GST-inclusive split of the same net amounts). Older purchases (e.g. #43, 2026-08-06) use the plain sum of `line_total`. `line_total` itself is `qty*unit_cost*(1-discount%)` and ignores scheme. So removing/changing a line must change the header by its scheme-adjusted value, not its `line_total`. Lesson: validate a money formula against untouched rows before applying it (my first fix of purchases 68/124 skipped this and had to be redone).
- **More checks (2026-11-13):** `check:integrity` also checks purchase headers against their lines (from 2026-08-07) and batch MRPs that are far below a sibling batch or below cost, and refuses to report clean if the login sees no stores (RLS would blind a non-bypass role). `scripts/db-status.cjs` and `check-integrity.cjs` use `SUPABASE_DB_URL` from the environment when `.env` is absent. `.github/workflows/integrity.yml` runs both daily but does NOTHING until the repo secret `INTEGRITY_DB_URL` exists (pooler URL of a read-only role: `scripts/sql/create-readonly-role.sql`, not yet created; BYPASSRLS grant not verified on this plan). Backups: the DB archives WAL continuously (wal-g, ~11k segments, 0 failures on 2026-11-13); whether a restore is available depends on the Supabase plan, which is NOT verified.
- **GST pricing era (2026-11-12):** TS code asks `isOldPricingEra(saleDate)` in `lib/gst-calculations.ts` (cutover 2026-07-16); SQL (create_sale_return, edit_sale, daily_summary_data) still uses the same date literal. No `gst_inclusive` column on purpose (would mean rewriting live money RPCs). Any new money code must branch on this. Payment rules also live in the DB now: `update_sale_payment` refuses mode credit when nothing is owed, and a trigger blocks deactivating a medicine that has stock.
- New tenant tables always get `store_id DEFAULT private.current_store_id()`.
- Sale creation only via `public.create_sale` RPC (SECURITY DEFINER, server-priced, FEFO).
- Purchases go through atomic RPCs (`create_purchase`/`update_purchase`), not multi-step client code.
- Both `unit_price` (sales) and `unit_cost` (purchases) are treated as GST-inclusive; taxable
  value/CGST/SGST are back-calculated server-side per line from each medicine's `gst_percent`
  (reverse GST calc) — never trust a client-computed total for either. **Except**: any sale
  with `sale_date` before 2026-07-16 was created by the pre-reverse-calc `create_sale`, which
  treated `unit_price` as EXCLUSIVE of GST (tax added on top). Nothing in `sales`/`sale_items`
  records which formula applied — infer it from `sale_date` before recomputing/auditing old rows.
  **`create_sale_return` and Phase 5's reports now correctly branch on this** (fixed
  2026-07-21, migration `20260721111347`) — an earlier version claimed to "sidestep" the
  ambiguity but actually didn't, under-refunding returns on pre-16-July sales. Similarly
  `create_purchase_return` branches on `purchases.is_gst_inclusive` (Phase 4) — a return
  against an exclusive-GST purchase was under-crediting before this fix. **Lesson: when a
  later phase adds a new pricing-mode flag/era split, audit every EARLIER phase's code
  that recomputes money from the same source columns — a bug audit "fixed" this in
  isolation for create_sale but didn't check whether Phase 3 (written after that fix, but
  before Phase 4) needed the same treatment.** `create_sale_return` also now prorates the
  sale's overall checkout-level `discount_amount` into the refund (reconstructed as
  `discount_ratio = discount_amount / (total + discount_amount)`, valid for both eras
  since discount_amount was always a single flat subtraction reaching the final total)
  — previously a return against a sale with a flat discount over-refunded.
- `medicine_batches.purchase_price` (the Gross Profit report's COGS basis) is written by
  `create_purchase`/`update_purchase` as `unit_cost * (1 - discount_percent/100)` — net of
  the line's Dis %, so a trade discount lands as extra margin when that stock sells, not as
  cost the store never actually paid. **Fixed 2026-08-03** (migration
  `20260803150000_batch_cost_reflects_purchase_discount.sql`, includes a backfill of
  existing batches from their most recent `purchase_items` row): both RPCs previously stored
  the raw pre-discount `unit_cost`, silently swallowing every purchase discount instead of
  showing it as profit — caught by the store owner noticing a 10% purchase discount wasn't
  reflected anywhere. Deliberately does **not** touch `scheme_percent` ("Sch %") the same
  way — that field was never part of the invoice's own subtotal/total math either (this
  system represents free-goods schemes via `free_quantity`, not a further price cut), so
  netting it out here would invent a discount that was never money-equivalent.
- **Standardized Dialog/Modal Layout**: All form & data dialogs use responsive width (`w-[95vw] sm:max-w-xl md:max-w-2xl` or up to `lg:max-w-5xl` for multi-column/tables), dynamic viewport height (`max-h-[88dvh]` / `max-h-[90dvh]` rather than static `vh` to prevent keyboard clipping), a pinned header (`shrink-0 border-b bg-card`), scrollable body (`flex-1 overflow-y-auto p-5 sm:p-6`), and a sticky footer (`shrink-0 border-t bg-card`) so action buttons never scroll off screen. Numeric inputs declare explicit `inputMode="decimal"` or `inputMode="numeric"` for mobile touch keyboards.
- **Flexible Excel Import Date Normalization**: `normalizeDateValue` in `src/lib/import/medicine-import-fields.ts` handles 2-part month/year (`12/27`, `01-28`), 3-part Indian dates (`31/12/2027`), text months (`Dec 2027`), and native Excel date serials (`46751`), automatically computing end-of-month dates (`2027-12-31`). Global fallback expiry is optional when per-row expiry is mapped.
- **Sale-side free items** ("buy 3 get 1 free" at the billing counter): `billing-client.tsx`
  has a per-line "Free" quantity input distinct from paid quantity; `create_sale` deducts
  `quantity + free_quantity` from `medicine_batches.quantity_on_hand` (the free unit leaves
  stock like any other) but computes revenue/GST from `quantity` only (free units are ₹0
  revenue, ₹0 tax) — both stored as separate columns on `sale_items`, fully auditable per
  line. **Gap found and fixed 2026-08-05**: the Gross Profit COGS calculation (duplicated in
  both `gross-profit/page.tsx` and `reports/page.tsx`'s own profit tab) multiplied
  `quantity * purchase_price` only, never fetching `free_quantity` — the free unit's real
  cost (it came out of paid-for stock) was invisible to both reports, silently overstating
  margin every time staff gave a free item. Fixed by selecting `free_quantity` in both
  queries and changing cost to `(quantity + free_quantity) * purchase_price` in both places
  — no migration/backfill needed since Gross Profit is computed live from `sale_items` on
  every read, not stored. **Confirmed live 2026-08-06** (Suraj reported a specific invoice,
  INV-20260725-0001, showing a scary negative Gross Profit in production): verified directly
  against prod DB — every line was a real "5 paid + 1 free" sale of Himalaya products at only
  ~11% markup; giving away 1 unit in 6 (≈16.7%) costs more than an 11% markup earns on the
  other 5, so the line-level loss is mathematically correct, not a bug — this fix is exactly
  what makes it visible now (pre-fix, the same invoice would've shown a healthy fake profit).
  Added a `+N free` indicator next to Qty in the Gross Profit Breakdown modal
  (`gross-profit/client.tsx`) and to its CSV export, threading `freeQuantity` through
  `ProfitDetailItem`, so a negative line is self-explanatory instead of looking like a bug —
  this exact confusion is why it's there.
- Only three GST slabs are valid for medical products (post 22-Sept-2025 rate card): 0% (nil/
  life-saving), 5% (standard medicines), 18% (supplements/equipment). `gstPercent` inputs are
  locked to a `<Select>` of exactly these three, not a free number — a free field previously
  let real typos (10%, 12%) into the live catalog.
- **Billing/subscription gating is enforced at the DB layer, not just the UI redirect**
  (migration `20260910090849_enforce_billing_gate_on_writes.sql`, written 2026-09-10 —
  confirmed live 2026-09-21, see status note). `private.store_in_good_standing(store_id)`
  mirrors `getAccountAccessBlock()` (`src/lib/auth/account-access.ts`) exactly — only
  `trial` (unexpired) and `active`, both also requiring `is_active`, pass. A shared
  `BEFORE INSERT OR UPDATE OR DELETE` trigger (`private.enforce_store_good_standing()`)
  is attached to every tenant business table — `chat_conversations`, `customers`,
  `customer_credit_transactions`, `expenses`, `medicine_batches`, `medicines`, `profiles`,
  `purchases`, `purchase_returns`, `sales`, `sale_returns`, `stock_adjustments`,
  `suppliers`, `supplier_payable_transactions` — blocking writes to a row whose store
  isn't in good standing, closing the gap where a suspended/trial-ended store's Server
  Actions or RPCs (`create_sale`, `create_purchase`, `adjust_stock`, etc.) still worked
  fine when called directly (curl, saved request), since the UI-level redirect was the
  only gate. Bypassed for `service_role` and platform admins, same pattern as
  `enforce_profile_update_rules`/`enforce_store_update_rules`. Deliberately excludes
  `audit_logs` (must stay writable to log the suspension itself), `feedback` (a
  suspended customer must still be able to complain/dispute), and `stores` (already has
  its own dedicated trigger for the sensitive fields; cosmetic ones stay editable). New
  tenant tables should get this trigger too — check this list when adding one.
- `customers.credit_balance` (receivables) and `suppliers.payable_balance` (payables, Phase 1
  of the stockist feature set) both work identically: an `AFTER INSERT` trigger on their ledger
  table (`customer_credit_transactions` / `supplier_payable_transactions`) is the only thing
  that updates the balance; a direct `UPDATE ... SET credit_balance/payable_balance = ...` is
  blocked by a guard trigger (`pg_trigger_depth() <= 1`). To correct a balance, INSERT a new
  `type = 'adjustment'` row for the delta — never delete/rewrite old ledger rows in place.
  **Gotcha found by a live multi-edit test**: when a function needs to reverse "what this
  purchase/sale currently contributes to the balance" (e.g. `update_purchase`/`delete_purchase`
  reversing a prior payable posting before re-computing), sum **all** ledger rows tied to that
  purchase/sale id — not just the original posting's `type`. Filtering to one type misses
  earlier `'adjustment'` reversals from previous edits and reverses a stale amount, corrupting
  the balance on the second edit. This only surfaces after 2+ edits or an edit-then-delete, so
  a single-pass test won't catch it — always test edit-edit-delete sequences for ledger-backed
  RPCs, not just create-once.
- **Customer detail page: Bills + Udhaar history merged into one running ledger — DONE
  2026-08-06** (Suraj, looking at a real customer's page in production, first got a
  running-balance column added to the separate Udhaar-history table, then asked to merge
  it into the Bills table entirely — "I don't want confusion here", everything in one
  place). `src/app/dashboard/customers/[id]/page.tsx` now renders exactly one table under
  "Detailed Purchase History (Bills)"; the separate Udhaar-history `<Card>` is gone.
  Built via a `MergedRow` discriminated union (`kind: "bill" | "payment" | "adjustment"`):
  every `sales` row becomes a bill row (its credited-to-Udhaar portion looked up from its
  linked `sale_credit` transaction via `sale_id`, not re-derived from total/amount_paid, so
  it can't drift from the real ledger); every `customer_credit_transactions` row of type
  `payment`/`adjustment` becomes its own row (`sale_credit` rows are skipped — that amount
  is already shown as part of its bill row, not duplicated). Both lists are merged, sorted
  ascending to accumulate one running balance correctly, then reversed for the existing
  newest-first display — so a bill paid fully in cash/UPI/card correctly shows "no change"
  to the balance, distinct from a bill that was billed to Udhaar. **Live-verified the math
  against real data, not just logic review**: Kishor Mokashi (customer id 21) — summing
  every transaction chronologically landed on exactly `-39760`, matching
  `customers.credit_balance` to the rupee. That negative number means the customer has
  *overpaid* (a ₹50,000 payment against a ₹10,240 due balance) — "Udhaar balance" showing
  negative reads as a paradox (Udhaar = debt), which was the real source of Suraj's "is this
  correct?" — fixed by adding a plain-language caption under the balance number: due /
  "paid ₹X in advance — no dues" / "fully settled", switched on sign. Also fixed while in
  here: `Customers.noNote` was untranslated English ("No note") in both hi.json and mr.json.
  Pure read-side UI change, no migration needed.
- **RecordPaymentDialog now warns before recording a payment against a no-dues customer —
  DONE 2026-08-06** (Suraj tested this live: recorded a ~₹39,760 payment against a customer
  who already had a -₹39,760 balance i.e. already-settled/advance, and it silently went to
  -₹79,520 — "how we're gonna make this confusion clear"). The dialog previously showed only
  the raw balance number with zero context and no guard. Now: (1) shows the same due/advance/
  settled framing as the customer page; (2) shows a warning box whenever `currentBalance <= 0`
  explaining a payment here adds to their advance instead of settling a debt; (3) a live
  "balance after this payment" preview as the amount is typed; (4) a separate warning if the
  entered amount exceeds what's actually due. Not blocked outright — a deliberate advance
  deposit is legitimate — just impossible to do by accident now. Also strengthened
  `advanceBalanceNote`'s copy itself (used on both the customer page and this dialog) to
  directly answer the recurring question: an advance balance is *adjusted against future
  purchases*, never paid back as cash — there's no refund flow in this app, only credit-sale
  offsetting (a later purchase billed as `type: credit` adds back to `credit_balance`,
  working the advance down over time). **Self-review caught a real bug**: `useAutoClose`
  closes the dialog by calling its `close` callback directly — `() => setOpen(false)` — which
  bypasses `onOpenChange` entirely, so the new controlled `amount` input never reset after a
  *successful* submission (only on manual close). Fixed by also clearing `amount` inside the
  `useAutoClose` callback itself, not relying on `onOpenChange` for that path.
- **Customer Payment Receipt Voucher (जमा पावती) system — DONE 2026-08-17** (Suraj requested
  a classic Indian ERP / Marg-style receipt voucher format for customer Udhaar payments).
  `src/app/dashboard/customers/[id]/receipt/[txId]/page.tsx` renders a server-side A4/A5
  printable receipt voucher showing Store Header, Indian Financial Year Period (`Period : 01-04-YYYY - 31-03-YYYY`),
  Voucher Type (`Receipt / जमा पावती`), Voucher No (`RCP-YYYYMM-XXXX`), Date & Day name, Ledger Grid
  with Old Balance, Credit (Received) amount, Closing Balance (Due / Advance / Cleared), Narration,
  and dual Signatures. Supported client-side via `src/components/payment-receipt-dialog.tsx` and
  `src/lib/receipt-pdf.ts` (with `next.config.ts` frameable headers exception for same-origin iframe
  PDF generation). Directly integrated into: (1) `RecordPaymentDialog` & `QuickRecordPaymentDialog`
  immediately upon recording a payment; (2) every payment row in the Customer detail ledger table
  (`/dashboard/customers/[id]`).
- **Gross Profit page color logic was actively misleading, fixed 2026-08-06** (Suraj: "keep
  profit in green and loss in red... still confusing"). Root cause, found by inspecting
  `globals.css`'s actual token values: `--warning` in this theme is a brown/amber
  (`#8a5a12` light / `#d99a3d` dark), **not red** — while loss indicators elsewhere used the
  real red token, `text-destructive`. Worse, three spots had no sign-based logic at all: the
  headline `MetricCard` "Gross Profit (period)" never passed a `tone` (always neutral text
  regardless of profit/loss), and the breakdown modal's "Gross Profit" stat card was
  hardcoded `bg-emerald-500/10 text-emerald-600` — **always green, even on a loss** — with
  "Profit Margin" next to it having no color at all. Also a design-system drift: positive
  profit used a raw Tailwind `emerald-600`/`emerald-400` instead of the theme's own
  `--success` token (a different, more saturated green than the rest of the app). Fixed by:
  extending `MetricCard`'s `tone` prop with `"destructive"`; wiring the headline card's tone
  to `total < 0`; swapping every `emerald-*` class for `text-success`/`bg-success`; making
  both modal stat cards (profit AND margin) share one sign-conditional color; and collapsing
  the daily table's 3-tier margin badge (a `>=15%` "good" threshold that left ordinary
  positive-but-<15%-margin days looking neutral-gray) down to the simple 2-tier green/red the
  ask was actually for. Also added Sort-by controls (field + asc/desc toggle) to both the
  Gross Profit Breakdown table (period/revenue/cost/profit/margin) and the Sale Breakdown
  table (name/quantity/revenue) — previously fixed-order only.
- A `"use server"` file may only export async functions — a Zod schema (or any other
  runtime value) exported from `actions/*.ts` breaks the build. Shared validation schemas
  live in `lib/validators.ts` and get imported into the action file, not defined there.
- `DropdownMenuItem` → always `onClick`, never `onSelect` (Base UI: silent no-op).
- `PaginationBar` is a client component: from a **Server Component** pass `prevHref`/`nextHref`
  strings, never `hrefForPage` (a function can't cross the server→client boundary; the page
  then fails its server render and silently falls back to client rendering). Found by a live
  browser test 2026-10-01 on the customers list, broken since the pagination commit 9fb3221.
- `Select.Value` needs an explicit `(value) => label` formatter — no auto-resolve.
- **A4 printables** (tax invoice, credit notes) are a fixed 794px sheet: give it `className="a4-print-sheet"`
  (globals.css scales it with `zoom: 0.92` in print) and an `@page { size: A4 portrait; margin: 8mm }` style.
  Never rely on `print:w-full` there (the inline 794px width wins), and keep the dashboard layout column
  `print:overflow-visible`; together these cut off GST%/Amount/totals on paper until 2026-10-07.
- Composition uses `render={<X/>}` prop, not `asChild`.
- **Phone widths (360–412px) & iPad (768–1024px) Responsive Guidelines (Audit & Hardening 2026-10-13)**:
  - **Safe-area insets & bottom navigation**: On iOS and gesture-based mobile devices, fixed/sticky bottom bars
    (like `TrialBottomBanner`, `billing-client.tsx` mobile checkout bar, and the mobile bottom navigation
    in `dashboard-nav.tsx`) must incorporate `env(safe-area-inset-bottom)`. In Tailwind v4, arbitrary properties like
    `pb-[calc(0.375rem+env(safe-area-inset-bottom))]` and `bottom-[calc(4.5rem+env(safe-area-inset-bottom))]` are used
    because `pb-safe` is not a default utility.
  - **iPad Layout & Sidebar horizontal blowout prevention**: On tablets/iPads (768px-1024px), the desktop sidebar
    is 224px wide (`w-56`), leaving ~544px for the main content column. In `dashboard/layout.tsx`, the main column
    container has `min-w-0` so wide child tables (inventory, purchases, reports) scroll within their own containers
    instead of pushing the entire page sideways.
  - **Flex controls & Custom date pickers**: All top action bars (customers, purchases, expenses, daily-collection,
    gross-profit, ledger, reports) use `flex-wrap gap-2` / `gap-3` so custom date pickers (`[from] to [to] [Apply]`)
    and search inputs wrap naturally without overflowing or colliding with pagination controls on ≤390px screens.
  - **Invoice mobile view**: Mobile store & customer headers use `min-w-0 flex-1 truncate` to prevent customer names
    from colliding on narrow screens; desktop invoice sheet has `overflow-x-auto` to protect iPad portrait view.
  - Still: a row of buttons must `flex-wrap` or use a grid (the invoice phone toolbar is `grid-cols-2`), and a wide
    table needs a stacked phone layout when its key figure would hide behind a sideways scroll (payment receipt voucher).
  - **Child & Sub-child Page Navigation Standard (2026-10-15, revised)**: ONE back button per detail/form page: the arrow
    in the sticky header (`HeaderTitle` + `getParentRoute` in `components/header-title.tsx`), never a second in-page "Back to..." link
    (`PageIntro` has no back props any more; the invoice/credit-note sheets have none either). Arrow label and the sub-page titles
    are translated (`Nav.backTo`, `Nav.paymentReceipt`...). Back uses real history when the previous screen was a normal in-app page
    (the header stays mounted, so it remembers `prevPath`), and the fixed parent when the page was opened directly or after a form
    (`/edit`, `/new`). Bills parent = `/dashboard/reports?tab=invoices` (the sidebar's Billing History), not Daily Collection.
    New detail/form routes need an entry in `getParentRoute` and a title in `renderTitle`.
  - **Mobile Dialog Table Reflow**: Dialogs containing multi-column tables or inline editors (e.g. `SubstituteFinderDialog`, `BatchesDialog`) must provide a mobile card list view (`block sm:hidden`) alongside the desktop table (`hidden sm:block`) to prevent horizontal squishing and unreadable columns on phones.
  - **Horizontal Table Overflow Containment**: Every dashboard table (`customers`, `suppliers`, `purchases`, `ledger`, `daily-collection`, `expenses`) must be wrapped in `<div className="overflow-x-auto">` to prevent layout blowout on mobile and iPad viewports. On narrow screens, secondary non-critical columns can reflow into stacked metadata under primary titles.
  - **Counter-First Workflow Shortcuts & Click-to-Call**: Customer detail page provides a 1-tap "Bill Customer" button passing `?customer=${id}` into `/dashboard/billing` with pre-selection. Supplier detail provides a "New Purchase" (`?supplierId=${id}`) shortcut. All customer and supplier phone numbers are wrapped in direct `tel:` links for instant dialer access on smartphones. Mobile POS floating bar shows live payment mode and provides a 1-tap jump to payment/customer selection.

- Full generated Supabase TS types unavailable (needs Docker); use `.returns<T>()` per-query.
- Never `git push` — Suraj pushes manually.
- Migrations get applied to the live DB via `npx supabase db push --db-url "$SUPABASE_DB_URL"`
  (no `supabase link` in this environment; `SUPABASE_DB_URL` is in `.env`). This is a real
  prod schema change — auto-mode blocks it, so surface it to Suraj rather than retrying.
  Gotcha: some past migrations were applied without going through CLI `db push`, so the
  remote migration-history table can be out of sync with what's actually live — always
  verify actual live schema (e.g. a quick `.select(col)` probe) before assuming a migration
  is/isn't applied, and use `supabase migration repair --status applied <version>` to fix
  history drift rather than blindly re-running old migration files.
- Live-test cleanup gotcha: `admin.from("stores").delete().eq("id", storeId)` can fail
  **silently** (no thrown error, just an `.error` field you must check) with
  `purchase_items_medicine_id_fkey` — Postgres doesn't guarantee `purchases`/`sales` (and
  their cascade-deleted items) are removed before `medicines` when both cascade from the
  same `stores` delete in one statement. Always delete `sales`/`purchases` (and
  `stock_adjustments`/`sale_returns`/`purchase_returns`/both ledger tables) for the test
  store explicitly *before* deleting the store itself, and check every cleanup step's
  `.error` — this bit two live-test scripts in this session and left orphaned test stores
  in production until caught by an unrelated report query.

## Change history
The dated log of past changes (what/why per feature) is in `BRAIN_HISTORY.md`. It is large: grep it, don't read it whole. Only edit this file for things that change *current state*; put the narrative in BRAIN_HISTORY.md.

## Full Project Structure
Tracked files only (`git ls-files`), excluding `node_modules/`, `public/`,
`New Front end design/`, and the vendored skill reference docs under
`.agents/skills/**` and `.claude/skills/**` (present, mirrored copies, rarely need
listing — see "Skills" note below).

```
Root
├── AGENTS.md              Next.js 16 breaking-changes warning — read before Next.js API work
├── SPECS.md                Full decision log/history — open only when you need rationale
├── AppPrompt                Original full spec/requirements doc (source of truth for scope)
├── NEXTJS_NOTES.md, README.md, RxSync.code-workspace
├── components.json, eslint.config.mjs, next.config.ts, postcss.config.mjs, tsconfig.json
├── package.json / package-lock.json, skills-lock.json, .env.example
│
├── messages/                en.json, hi.json, mr.json  (next-intl translation catalogs)
│
├── supabase/
│   ├── config.toml
│   └── migrations/          24 files, chronological, never hand-edit live schema:
│       20260713125104_init_schema.sql
│       20260713125109_security_helpers_and_rls.sql
│       20260713125114_triggers_and_functions.sql
│       20260713125119_reporting_views.sql
│       20260713130839_optimize_rls_policies.sql
│       20260713145458_store_id_defaults.sql
│       20260713181014_billing_validation_guards.sql
│       20260715090950_create_platform_announcements.sql
│       20260715122000_add_invoice_branding.sql
│       20260715124500_add_invoice_extra_fields.sql
│       20260715130100_atomic_purchases.sql
│       20260716000000_add_invoice_line_features.sql
│       20260716000001_update_rpc_for_invoice_lines.sql
│       20260720165819_purchase_gst_reverse_calc.sql
│       20260720175716_purchase_gst_percent_client_supplied.sql
│       20260720180728_fix_create_sale_discount_guards.sql
│       20260720192221_supplier_payable_ledger.sql        (stockist Phase 1)
│       20260720194457_fix_supplier_payable_reversal.sql  (stockist Phase 1 bugfix)
│       20260720195022_stock_adjustments.sql               (stockist Phase 2, UI done)
│       20260720195635_credit_notes.sql                    (stockist Phase 3, done)
│       20260721104348_pack_hierarchy_gst_toggle_customer_area.sql (stockist Phase 4, done)
│       20260721111347_fix_returns_gst_formula_and_discount.sql (post-launch audit fix)
│       20260721114131_fix_returns_concurrent_over_return.sql (post-launch polish fix)
│       20260803123000_medicine_name_unique_per_store.sql (closes an import/add-medicine
│                                                            duplicate-name race)
│       20260803150000_batch_cost_reflects_purchase_discount.sql (applied live)
│       20260805092554_self_serve_signup_trial.sql (adds stores.trial_ends_at — applied live)
│       ... (list not exhaustive past this point — several more migrations shipped
│                                                            2026-08-06/07, see status log above)
│       20260807130000_harden_purchase_rpcs_role_check.sql (applied live)
│       ... (48 files total as of 2026-09-21 — full chronological list: `ls supabase/migrations/`)
│       20260910064655_fix_profile_privilege_escalation.sql       — WRITTEN, NOT YET
│       20260910074204_fix_credit_limit_race_and_store_rls.sql    — PUSHED LIVE. Verified
│       20260910074935_normalize_purchase_price_to_gst_exclusive.sql — via `supabase migration
│       20260910090849_enforce_billing_gate_on_writes.sql         — list --db-url` 2026-09-21:
│                                                            all 4 show empty `remote`. These are
│                                                            real fixes sitting inert on prod,
│                                                            not routine — #1 closes a
│                                                            self-serve privilege-escalation hole,
│                                                            #4 closes the billing/suspension-gate
│                                                            bypass documented above. Surface to
│                                                            Suraj for `db push`, don't push
│                                                            unprompted (standing auto-mode rule).
│
└── src/
    ├── proxy.ts              Next 16's middleware.ts equivalent (renamed per framework convention)
    │
    ├── app/
    │   ├── page.tsx (auth redirect + <LandingPage/>), layout.tsx, globals.css, favicon.ico
    │   ├── api/chat/          route.ts (POST, streamText+OpenRouter, auth-gated)
    │   ├── api/cron/daily-summary/ route.ts (GET+POST, Bearer CRON_SECRET; pg_cron + Vercel Cron)
    │   ├── api/cron/daily-ops/   route.ts (renewal reminders + admin brief, pg_cron 10:00/13:00 IST)
    │   ├── pay/[token]/          public UPI payment page for udhaar customers (signed link)
    │   ├── login/            page.tsx, login-form.tsx (incl. "Continue with Google" button —
    │   │                      Firebase signInWithPopup bridged to supabase.auth.signInWithIdToken,
    │   │                      no server route involved, see 2026-09-07 status note)
    │   ├── signup/            page.tsx, signup-form.tsx (public self-serve signup; creates an
    │   │                      UNVERIFIED account and redirects to /verify-email)
    │   ├── verify-email/      page.tsx, verify-email-form.tsx (enter the emailed code, resend with
    │   │                      60 s cooldown) · forgot-password/ · reset-password/ (same pattern;
    │   │                      all three share components/auth-shell.tsx; actions in
    │   │                      lib/actions/{verify-email,password-reset}.ts, helpers in lib/auth/,
    │   │                      email sending in lib/email.ts — see 2026-09-24 status note)
    │   ├── onboarding/        page.tsx, onboarding-form.tsx (mandatory store-name+phone step
    │   │                      for a brand-new Google sign-in; gated in dashboard/layout.tsx)
    │   ├── trial-ended/       page.tsx · account-suspended/  page.tsx
    │   ├── terms/, privacy/, faq/   page.tsx each (draft legal content
    │   │     + FAQ; cross-linked via components/legal-page-nav.tsx)
    │   ├── admin/            platform-admin area (+ payments/, health/, system/, brand-assets/ (page, brand-assets-client), emails/ (page, email-controls,
    │   │                     email-log-actions, store-email-row), stores/[id]/ (page, store-notes,
    │   │                     snooze-reminders, export/route.ts),
    │   │                     confirm-by-name-dialog.tsx, record-subscription-payment-dialog.tsx)
    │   ├── subscription-receipt/[id]/  printable RxSync subscription receipt (admin + owner, RLS)
    │   │   ├── page.tsx, layout.tsx, admin-sidebar.tsx, analytics-charts.tsx
    │   │   ├── add-store-form.tsx, edit-store-dialog.tsx, reset-password-dialog.tsx
    │   │   ├── store-list-client.tsx, store-row-actions.tsx
    │   │   ├── announcements/   page.tsx, add-announcement-dialog.tsx, announcement-list-client.tsx
    │   │   └── stores/          page.tsx, impersonate-button.tsx
    │   └── dashboard/        store-scoped app
    │       ├── page.tsx, layout.tsx, announcement-banner.tsx, impersonation-banner.tsx
    │       ├── billing/         page.tsx, billing-client.tsx, substitute-finder-dialog.tsx (F4 Salt/Molecule Substitute Finder),
    │       │                    held-bills-menu.tsx (Hold/park bills, localStorage)
    │       ├── inventory/       page.tsx, medicine-form-dialog.tsx, medicine-row-actions.tsx,
    │       │                    batches-dialog.tsx, inventory-search.tsx, stock-adjustment-dialog.tsx,
    │       │                    import-medicines-dialog.tsx, bulk-selection.tsx, inactive-medicine-actions.tsx
    │       ├── purchases/       page.tsx, purchases-client.tsx (search), new-purchase-form.tsx,
    │       │                    purchase-row-actions.tsx, purchase-return-dialog.tsx,
    │       │                    new/page.tsx, [id]/edit/page.tsx
    │       ├── customers/       page.tsx, customer-form-dialog.tsx, record-payment-dialog.tsx,
    │       │                    [id]/page.tsx, [id]/receipt/[txId]/page.tsx (Marg/Tally printable payment voucher)
    │       ├── suppliers/       page.tsx, suppliers-client.tsx (search), supplier-form-dialog.tsx,
    │       │                    supplier-row-actions.tsx, record-supplier-payment-dialog.tsx, [id]/page.tsx
    │       ├── expenses/        page.tsx, expenses-client.tsx, expense-form-dialog.tsx, delete-expense-button.tsx (Store Expense Tracker)
    │       ├── sales/           [id]/edit/page.tsx + edit-bill-form.tsx (Edit Bill → edit_sale RPC),
    │       │                    [id]/invoice/page.tsx (A4 tax invoice & native mobile card view; on-screen
    │       │                    actions & notices styled with cream/sage theme tokens outside #invoice-print-sheet),
    │       │                    [id]/invoice/invoice-notices.tsx (collapsible, compact theme-cohesive accordions
    │       │                    for credit notes & edit revisions; print:hidden),
    │       │                    [id]/invoice/print-button.tsx,
    │       │                    [id]/invoice/return-items-dialog.tsx, [id]/invoice/cancel-bill-button.tsx,
    │       │                    [id]/invoice/edit-payment-button.tsx, [id]/invoice/receipt/page.tsx
    │       │                    (80mm thermal-roll receipt, separate @page rule — see 2026-09-21
    │       │                    status note), [id]/invoice/receipt/print-button.tsx
    │       ├── credit-notes/    sale/[id]/page.tsx, purchase/[id]/page.tsx (printable, reuse
    │       │                    the sales invoice's PrintButton, linked from Reports)
    │       ├── reports/         page.tsx, reports-client.tsx (Daily sales, All Invoices,
    │       │                    Schedule H/H1 Regulatory Register, Company Wise, Breakdown,
    │       │                    Credit Notes, Stock Issue, Low Stock, Expiring)
    │       ├── gross-profit/    page.tsx, client.tsx (includes Operating Expenses & Net Profit math)
    │       ├── outstanding/     page.tsx, client.tsx (split from reports/, same refactor)
    │       ├── ledger/          page.tsx, client.tsx (split from reports/, same refactor —
    │       │                    also holds the generic "Payments Only" party/stockist view)
    │       ├── daily-collection/ page.tsx, client.tsx (includes Cash Outflow from counter expenses & Net Drawer Cash)
    │       ├── activity/        page.tsx (owner-only audit_logs viewer)
    │       └── settings/        page.tsx, profile-form.tsx, password-form.tsx,
    │       │                    edit-team-member-dialog.tsx,
    │                            preferences-form.tsx, store-form.tsx, email-reports-form.tsx
    │
    ├── components/
    │   ├── brand-logo.tsx (adaptive light/dark BrandLogo: horizontal widescreen lockup for navbars/headers with bounded height, squircle icon, stacked master for hero, plus print overrides),
    │   ├── app-header.tsx, chat-widget.tsx (floating AI assistant, dashboard-only),
    │   │   google-signin-button.tsx (GoogleSignInSection — shared "Continue with Google"
    │   │   button+divider, used by both login-form.tsx and signup-form.tsx; see
    │   │   2026-09-07 status note),
    │   │   dashboard-nav.tsx, feedback-dialog.tsx, header-title.tsx,
    │   │   language-switcher.tsx, legal-page-nav.tsx, metric-card.tsx, page-intro.tsx,
    │   │   sales-trend-chart.tsx, searchable-medicine-select.tsx (generic search+scroll
    │   │   combobox for large client-loaded lists, used by purchases' medicine picker),
    │   │   sign-out-button.tsx, theme-provider.tsx, user-nav.tsx, whatsapp-share-button.tsx
    │   │   (shared wa.me share dialog — phone + editable message, used across reports/details),
    │   │   invoice-share-dialog.tsx (customer bill rows: Print vs. Share-actual-PDF-on-
    │   │   WhatsApp popup — DONE 2026-08-17, see status note; generates+uploads a PDF then
    │   │   reuses whatsapp.ts's send mechanics, distinct from the text-only whatsapp-share-button),
    │   │   barcode-scanner-dialog.tsx (camera scan modal, @zxing/browser dynamic import; continuous/torch/photo — see 2026-10-12 note,
    │   │   mobile-only — see 2026-09-04 status note; used by billing-client.tsx +
    │   │   medicine-form-dialog.tsx),
    │   │   reason-confirm-dialog.tsx (mandatory-reason confirm for corrections),
    │   │   reverse-payment-button.tsx (customer/supplier payment reversal),
    │   │   merge-into-dialog.tsx (pick merge target for customer/medicine)
    │   └── ui/                shadcn/Base UI primitives (rethemed): alert(-dialog), avatar,
    │                          badge, button, card, checkbox, dialog, dropdown-menu, input,
    │                          label, popover, select, separator, sheet, skeleton, sonner,
    │                          switch, table, tabs, textarea
    │
    ├── lib/
    │   ├── actions/            Server Actions — admin(-stores), announcements, auth, billing,
    │   │                      corrections (cancelSale, updateBatchDetails, reverse*Payment),
    │   │                      email-reports (owner), admin-emails (Email Management), admin-store-notes,
    │   │                      admin-billing (payments, void, close/reopen/delete store, feedback priority),
    │   │                      customers, expenses (createExpense, updateExpense, deleteExpense),
    │   │                      locale, medicines (incl. bulkImportMedicines), onboarding
    │   │                      (completeOnboarding — Google-signup store/profile creation),
    │   │                      purchase-returns, purchases, reports, sale-returns, sale-edit (editSale), settings,
    │   │                      signup (public self-serve, distinct from admin-stores'
    │   │                      admin-only createStore), stock-adjustments, stores, suppliers, ui
    │   ├── auth/                get-profile.ts
    │   ├── firebase/             client.ts (Google Sign-In only — app+auth+GoogleAuthProvider
    │   │                        singleton, browser-only, NEXT_PUBLIC_FIREBASE_* env config)
    │   ├── import/               medicine-import-fields.ts (column-matching heuristic, row
    │   │                        shaping — pure/sync, safe for client+server), spreadsheet-parser.ts
    │   │                        (exceljs/papaparse file→rows, browser-only)
    │   ├── supabase/            client.ts, server.ts, admin.ts (service-role, admin-only)
    │   ├── utils.ts, validators.ts (incl. shared medicineSchema & expenseSchema)
    │   ├── daily-summary/        types.ts, template.ts (pure email renderer), service.ts (due/claim/send,
    │   │                        Gmail budget), time.ts · app-url.ts (getAppBaseUrl)
    │   ├── renewals/             stages.ts, template.ts, service.ts · admin-digest/ template.ts, service.ts
    │   ├── email-ui.ts, email-log.ts (preview/resend all kinds), cron-auth.ts
    │   ├── upi.ts (UPI QR parse/build), bill-due.ts, gst-states.ts, pay-link.ts,
    │   │   sale-edit.ts (edit window/eligibility + computeBillTotals, mirrors edit_sale)
    │   ├── whatsapp.ts           normalizeIndianPhone, buildWhatsAppShareUrl — shared by
    │   │                        whatsapp-share-button.tsx, no server/client boundary issue
    │   ├── invoice-pdf.ts        generateInvoicePdfBlob(saleId) — client-only, snapshots the
    │   │                        real invoice page (off-screen iframe) into a PDF via jspdf +
    │   │                        html2canvas-pro; used only by invoice-share-dialog.tsx
    │   ├── chat-history.ts       getChatHistory/saveChatMessages — server-only, backs the
    │   │                        chatbot widget's persistence (public.chat_conversations)
    │
    ├── hooks/                   use-auto-close.ts, use-is-mobile-device.ts (UA-sniff via
    │                            useSyncExternalStore, not useEffect+setState — see lint note
    │                            in 2026-09-04 barcode-scanning status entry), use-pagination.ts
    │                            (client-side array pagination w/ resetKey — see 2026-09-30
    │                            pagination status entry; paired w/ components/ui/pagination-bar.tsx)
    └── i18n/                    config.ts, request.ts
```

**Skills:** `.agents/skills/` (source, symlinked into `.claude/skills/`) holds vendored
reference material — `frontend-design`, `supabase`, `supabase-postgres-best-practices`,
`vercel-react-best-practices`, `webapp-testing`, `find-skills`. Don't enumerate their
contents here; consult a specific skill file only when doing work it covers.


- **Migration (2026-11-12):** `20261112110000_block_deactivating_stocked_medicines.sql` was tested in rolled-back transactions on live data, then APPLIED live 2026-11-12 (trigger and bulk function verified). It adds trigger `medicines_block_deactivate_with_stock` (blocks is_active true->false while any batch has stock) and makes `bulk_update_medicines('deactivate')` skip stocked medicines and return `skipped_with_stock` (UI toast `Corrections.bulkSkippedStock`). Apply: `node scripts/apply-migration.cjs <file>`; the app works before and after it.

## Token-saving rules for this project
- Trust this file for stack/architecture/file-location facts — don't re-verify with Glob/ls.
- Don't re-read SPECS.md's full decision log unless the task needs historical rationale.
- Don't re-grep `node_modules/next/dist/docs/` speculatively — only for a specific
  Next.js API you're actually about to use and are unsure has changed.
- Skip the Explore agent for anything answerable from the structure above; use direct
  Read/Grep on the specific file instead.
- Prefer Edit over Write; prefer reading only the section you need (offset/limit) over
  whole-file reads on large files (SPECS.md, migrations, this file once it's large).
- When this file itself needs updating, Edit the stale lines — don't Read-then-rewrite
  the whole document if only a status line or one file entry changed.

