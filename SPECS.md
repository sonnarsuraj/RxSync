# RxSync — Project Specs & Decision Log

This file is the living record of what RxSync is, the decisions behind it, and what's been built so far. Update it whenever a meaningful decision or milestone happens — this is not a one-time doc.

## 1. What RxSync Is

A multi-tenant SaaS pharmacy management platform for the Indian market. One admin (the platform owner) onboards independent medical store owners as tenants; each store gets its own isolated data (inventory, billing, customers, suppliers) inside a shared database, gated by Row-Level Security.

Full original functional/nonfunctional requirements and AI-assisted build plan: see [AppPrompt](AppPrompt) (source design doc this project is built from).

## 2. Decision Log

Newest first. Each entry: date, decision, why.

### 2026-07-13 — Functional bug sweep + dashboard redesign

A dedicated functional-check pass (fresh Playwright script driving real create/edit/deactivate/search/billing-edge-case flows against a throwaway store, not just the happy-path smoke test) surfaced several real bugs beyond the store_id one already documented below. All fixed and re-verified with a full green run afterward:

- **`onSelect` on `DropdownMenuItem` is a silent no-op in this Base UI build** — `onSelect` is the native DOM text-selection event, not a Radix-style menu-select callback, and Base UI's `Menu.Item` doesn't render anything that emits it. `handleDelete`/`handleDeactivate` wired via `onSelect` were never actually called; the menu just closed with no effect. Switched every menu-item handler to `onClick`. **Rule of thumb for this codebase: `DropdownMenuItem` always uses `onClick`, never `onSelect`.**
- **`useAutoClose` stopped closing dialogs after the first successful use of a long-lived dialog instance** — comparing `state.success` *by value* only catches the transition from falsy to `true` once; reopening the same "Add" button or the same row's "Edit" dialog a second time left `state.success` already `true` from before, so nothing looked like it had "changed" and the dialog silently stayed open (with the form fields reset by React's own post-submit form reset, so it *looked* like a fresh empty add dialog sitting open on top of a successful save). Fixed by comparing the whole `useActionState` state *object by reference* instead — a fresh object every action call, success or not.
- **Calling a parent's `setState` synchronously during a child's render** (the controlled-dialog case, e.g. `MedicineFormDialog`'s `useAutoClose` calling `MedicineRowActions`'s `setEditOpen`) throws React's "Cannot update a component while rendering a different component." Render-time state adjustment is only valid for a component's *own* state; cross-component notification belongs in a `useEffect`. `useAutoClose` now uses one — this is a case the "avoid setState in effect" lint rule does *not* cover, since it only flags mirroring a value into local state, not calling an external callback.
- **Nesting a `DialogTrigger`/`Dialog` inside a `DropdownMenuItem` doesn't reliably open in Base UI** — the menu's own close-on-select behavior races the dialog's open, and the dialog silently never opens. Fixed by decoupling: row-action dialogs (`SupplierFormDialog`, `MedicineFormDialog`, `BatchesDialog`) now accept optional controlled `open`/`onOpenChange` props, and the row-actions components manage that state themselves, triggered by a plain `onClick` on the menu item — no dialog ever lives inside the menu's DOM.
- **Uncontrolled inputs' `defaultValue` only applies once** — a row's `SupplierFormDialog`/`MedicineFormDialog` instance persists across multiple edits of *different* rows' data over the component's lifetime is not the risk (each row has its own instance), but reopening the *same* row's edit dialog after its underlying record changed (e.g. after a successful edit) left stale values in the form, since React does not re-apply a changed `defaultValue` to an already-mounted uncontrolled input. Fixed by keying the `<form>` on `` `open-${record.id}` `` vs `"closed"`, forcing a fresh mount (and fresh `defaultValue`s) every time the dialog opens.
- **Inventory search silently did nothing** — it was a plain `<form>` with no submit button, relying on the browser's native GET-on-Enter submission with zero visual affordance that Enter was needed. Rebuilt as a debounced, live client-side search (`InventorySearch`, mirrors the pattern already used in Billing) that updates the URL's `q` param via `router.replace` as the user types — matches user expectations and doesn't require a keypress most users won't think to try.
- **`createStore` could leave an orphaned `stores` row** if the subsequent `profiles` insert failed after the store insert succeeded — only the auth user was rolled back. Now rolls back the store row too.

**Dashboard rebuilt** to be substantially more useful, not just prettier: a time-of-day-aware greeting; a "Getting started" numbered checklist shown only for a genuinely empty store (zero medicines) that disappears once real data exists; a 7-day sales trend bar chart (`SalesTrendChart` — hand-built per the dataviz skill's guidance: single hue, thin bars with 4px rounded data-ends, hover tooltip, muted-gray treatment for zero-value days so the axis stays legible without implying missing data is an error); actionable low-stock and expiring-batch lists (name + quantity/days-left, not just a bare count, with a direct "Record a purchase →" link) alongside the existing stat tiles; and a recent-sales feed (last 5, customer + amount + timestamp). All still respects the existing store-scoped RLS — every query here is the same authenticated Supabase client used everywhere else.

### 2026-07-13 — Foundational product & architecture decisions

**Hosting & stack**
- Frontend + API: Next.js (App Router, TypeScript, Tailwind CSS), deployed on Vercel, free tier to start.
- Backend/data: Supabase (Postgres, Auth, Storage), free tier to start. Existing Supabase project already provisioned (ref `epjayksrocvcafntrqdj`).
- Domain: none yet — will be purchased later once the product is validated.
- No separate Express/Node server. The Next.js frontend talks directly to Supabase (client SDK, RLS-enforced) for standard CRUD. Next.js API Route Handlers are reserved for logic that must run server-side: atomic sale+stock transactions, GST invoice PDF generation, admin-only store provisioning (service-role key, never exposed to the browser). Scheduled jobs (e.g. nightly expiry alerts) use Supabase Edge Functions or Vercel Cron.

**Multi-tenancy & business model**
- SaaS from day one: the user is the platform admin and manually creates/onboards each store (no public self-serve signup in v1).
- Shared Supabase project, single schema, tenant isolation via a `store_id` column + Row-Level Security policies on every tenant-scoped table (not schema-per-tenant).
- Free for store owners at launch; subscription billing planned later. The `stores` table carries a `plan`/`subscription_status` field from the start so billing can be added later without a schema migration. No payment gateway integration yet.
- One account = one store for v1 (no multi-branch support under a single owner).
- Target rollout: small pilot of 1–5 stores, no fixed launch deadline — favor steady validation over rushing features.

**Roles**
- Two-tier RBAC: platform admin (the user) sits above store-level roles. Within a store: Owner, Pharmacist, Accountant, Staff (per the original doc), scoped to that store's `store_id`.

**Localization**
- UI must support English, Hindi, and Marathi from v1 (hard requirement, not phase 2) — target users are often non-technical pharmacy staff.

**Auth**
- Email + password via Supabase Auth. Phone+OTP was considered but rejected for v1 because it requires a paid SMS provider (Twilio/MSG91), which doesn't fit the free-tier-first approach. Magic link was also considered but password was preferred.

**Pharmacy-domain scope**
- **Loose/sub-unit selling is required**: inventory tracks pack size (e.g. strip of 10 tablets) and allows selling partial quantities — a real, common Indian pharmacy behavior, built into the initial schema rather than retrofitted.
- **Payments are recorded, not processed**: billing just labels the payment mode (cash/card/UPI); no payment gateway or UPI QR generation in v1.
- **Invoice printing**: standard A4/PDF only in v1, no thermal 58/80mm receipt printer support.
- **Prescription compliance in scope**: medicines can be flagged as Schedule H/H1/X (prescription-required); billing should prompt staff for a prescription note/attachment before completing such a sale.
- **Customer running credit ("udhaar") is required**: customers can carry a balance and pay it down over time.
- **Data import**: manual entry only for v1, no CSV/Excel bulk import tooling.
- **Offline billing**: explicitly deferred to Phase 2 — v1 is online-only.

**UI/UX**
- shadcn/ui + Tailwind CSS for accessible, consistent components with minimal custom design work.
- Design priority: process clarity and ease of use for non-technical users over feature density — large touch targets, minimal required fields, smart defaults, visually clean and stable layouts.

**Engineering conventions (standing rule)**
- Supabase migrations live under `supabase/migrations/` using the Supabase CLI's timestamped naming convention, applied strictly in sequence.
- Next.js app structure follows standard App Router conventions for whatever Next.js version is installed (this project scaffolded on Next.js 16 — bundled docs at `node_modules/next/dist/docs/` are the source of truth over general training knowledge, since 16 has real breaking changes from 13/14).
- This file (`SPECS.md`) must be kept current as the project progresses.
- Relevant installed "skills" (see §4) should inform every non-trivial prompt/change touching React/Next.js, Supabase/Postgres, and UI/UX work.

### 2026-07-13 — Database schema applied

Four-migration sequence applied to the live Supabase project (`supabase/migrations/`), verified clean against `supabase db advisors` (no security or performance findings remaining):

1. **`init_schema`** — enums (`user_role`, `payment_mode`, `sale_status`, `credit_transaction_type`); core tables: `stores`, `profiles`, `suppliers`, `customers`, `medicines`, `medicine_batches`, `purchases`, `purchase_items`, `sales`, `sale_items`, `customer_credit_transactions`.
2. **`security_helpers_and_rls`** — `private` schema (not exposed to the Data API) with SECURITY DEFINER helpers (`current_store_id`, `current_role`, `is_platform_admin`, `can_edit_inventory`); RLS enabled and policies added on every table.
3. **`triggers_and_functions`** — `updated_at` maintenance; a privilege-escalation guard on `profiles` (role/store_id/is_active can't be self-granted); a `pg_trigger_depth()`-based guard so `customers.credit_balance` can only change via the ledger, never a direct client UPDATE; `public.create_sale(...)` — the only path that creates a sale, atomically deducting batch stock (FEFO via explicit `batch_id`, row-locked against oversell), pricing every line server-side from `medicines` (never trusting client-supplied prices), and writing a `customer_credit_transactions` row when underpaid.
4. **`reporting_views`** — `v_low_stock`, `v_expiring_batches` (both `security_invoker = true`, so they inherit the querying user's RLS automatically).
5. **`optimize_rls_policies`** (follow-up) — consolidated a redundant `<table>_platform_admin_all` policy into each table's per-action policy (was causing Postgres to evaluate two permissive policies per query); added 2 missing FK indexes flagged by the advisor.

**Key design decisions baked into the schema:**
- Stock is tracked in **base units only** (e.g. individual tablets) on `medicine_batches`, never packs — so loose/sub-unit selling needs no separate code path, just `quantity < pack_size`.
- `medicines` (catalog) is separate from `medicine_batches` (physical stock per batch) specifically so a medicine can have multiple batches in stock with different expiry dates at once — needed for accurate expiry alerts and FEFO dispensing, which a single batch/expiry field on the medicine itself couldn't support.
- Inventory-editing rights (`medicines`, `medicine_batches`, `suppliers`, `purchases`) are restricted to `owner`/`pharmacist` via `private.can_edit_inventory()`, matching "staff can bill but not alter inventory." Billing staff can still trigger stock deduction because `create_sale` is SECURITY DEFINER and checks authorization itself rather than relying on the table's write policy.
- `stores.plan` / `subscription_status` exist now (both default to free/active) so billing can be added later without a migration.

## 3. Architecture Snapshot

```
Client (Next.js PWA, en/hi/mr)
   │
   ├── Supabase client SDK (RLS-enforced) ── most CRUD reads/writes
   │
   ├── Next.js Server Actions (src/lib/actions/*) ── server-only logic:
   │      - store provisioning (admin only, service-role key via
   │        src/lib/supabase/admin.ts)
   │      - purchases (multi-step: purchase + batch upsert + line items)
   │      - customer payments, supplier/medicine/customer CRUD
   │
   └── public.create_sale Postgres RPC (SECURITY DEFINER) ── the one
          path that creates a sale: atomic stock deduction, server-priced
          from `medicines` (never trusts client price), writes the credit
          ledger row when underpaid. Called from src/lib/actions/billing.ts.

Supabase (single project, shared schema)
   - Postgres: stores, profiles, medicines, medicine_batches, sales,
     sale_items, purchases, purchase_items, suppliers, customers,
     customer_credit_transactions
   - Auth: email + password
   - Row-Level Security: every tenant table scoped by store_id (+ a
     store_id column DEFAULT to private.current_store_id() as a safety
     net — see migration 6 below)
```

GST invoice PDF export and Storage (prescription images) are not built yet — noted in §6.

Full ER diagram and system diagram (pre-multi-tenancy revision): see [AppPrompt §2](AppPrompt).

## 4. Tooling — Installed Skills

Installed via `npx skills add` (vercel-labs/skills ecosystem) on 2026-07-13, used as mandatory reference material for relevant work:

| Skill | Source | Use |
|---|---|---|
| `find-skills` | vercel-labs/skills | Discover further skills as new needs arise |
| `vercel-react-best-practices` | vercel-labs/agent-skills | React/Next.js code quality |
| `supabase-postgres-best-practices` | supabase/agent-skills | Schema/RLS/query design |
| `supabase` | supabase/agent-skills | General Supabase client/auth usage |
| `frontend-design` | anthropics/skills | UI/UX quality and visual consistency |
| `webapp-testing` | anthropics/skills | Verifying the app works end-to-end |

Installed at `.agents/skills/*`, symlinked into `.claude/skills/*` for this environment.

## 5. Progress Log

- **2026-07-13** — Repo initialized (git). Secrets in `.env` protected via `.gitignore` before first commit; connection string fixed to use the session pooler (`aws-0-ap-southeast-2.pooler.supabase.com`) since the direct `db.<ref>.supabase.co` host requires IPv6/a paid add-on not available on this network. Skills tooling installed. Next.js 16 app scaffolded (TypeScript, Tailwind, App Router, `src/` dir). shadcn/ui initialized with a core component set. Supabase client/server/proxy wired with `@supabase/ssr` (Next.js 16 renamed `middleware.ts` → `proxy.ts`; migrated accordingly). i18n (next-intl, cookie-based, no URL prefix) set up for en/hi/mr. Full multi-tenant SQL schema designed and applied to the live Supabase project via 5 migrations (see §2 above), verified clean against `supabase db advisors`.

  Core app shell built: login page (email+password), role-based root redirect, admin area (store list + "Add store" dialog that provisions an owner login), store dashboard shell (header with store name, language switcher, sign-out) with a welcome page. Platform admin account created for the user (sonnarsuraj7@gmail.com).

  End-to-end verified with Playwright against the real dev server: unauthenticated redirect → admin login → store creation (owner auth user + store + profile all provisioned correctly) → new owner login lands on `/dashboard` scoped to their own store via RLS → language switcher correctly re-renders in Hindi (~1s round trip via server action + `router.refresh()`) → zero browser console errors/warnings throughout. Test store/owner cleaned up from the live database afterward.

  Two bugs found and fixed during verification: (1) `globals.css` had a circular `--font-sans: var(--font-sans)` reference from the shadcn template, silently breaking the Geist font and falling back to serif — fixed to point at `--font-geist-sans`. (2) `middleware.ts` used the deprecated Next.js 16 convention — renamed to `proxy.ts` per the framework's own migration guide.

### 2026-07-13 — Full feature set built, verified, and polished

All remaining Phase 1 modules built out: **Suppliers** (CRUD), **Inventory** (medicine catalog CRUD + a batches view showing per-batch expiry/stock with 30-day warning badges), **Purchases** (dynamic-line-item form; upserts `medicine_batches` by `(medicine_id, batch_no)`, increments stock, links `purchase_items`), **Customers** (CRUD + per-customer credit ledger page with a "record payment" action), **Billing/POS** (live medicine search, ZXing camera barcode scanning, FEFO batch auto-selection, GST-aware cart, credit sale support, prescription-note capture for Rx-flagged items, calls `create_sale`), **Reports** (tabbed: daily sales last 7 days, low stock, expiring batches — backed by the `v_low_stock`/`v_expiring_batches` views). Dashboard rebuilt with live stats (today's sales, low stock count, expiring count, outstanding credit) and quick-action buttons. Real nav added (icons, active state, mobile slide-out drawer via Sheet).

**A migration was added: `store_id_defaults`** — every tenant table's `store_id` column now `DEFAULT`s to `private.current_store_id()`. This was a direct fix for a real bug: the suppliers/customers/medicines/purchases actions inserted rows without setting `store_id`, which RLS correctly rejected (NULL ≠ current store) but surfaced as an opaque "could not save" error. The default makes the common case work even if application code forgets the column again — chosen over patching every call site because it closes the whole bug class, not just the four instances found.

**Base UI gotchas discovered while building** (this shadcn install uses `@base-ui/react`, not Radix — matters for any future component work here):
- Composition uses a `render` prop, not `asChild` (e.g. `<DialogTrigger render={<Button>...} />`, not `<DialogTrigger asChild><Button>...</Button></DialogTrigger>`).
- `Select.Value` does **not** auto-resolve the selected item's label the way Radix does — without a `children` formatter function `(value) => label`, it silently renders the raw value (e.g. a numeric id) instead of the item's text. Every `SelectValue` in this codebase now passes an explicit formatter; do the same for any new `Select`.
- A `Button` rendered via `render={<Link .../>}` needs `nativeButton={false}`, or Base UI logs an accessibility warning (the rendered element isn't a real `<button>`).
- `onValueChange` on `Select` receives `string | null`, not just `string` — handlers must account for `null`.

**Other real bugs found and fixed during verification** (beyond the store_id one above): `createStore` didn't roll back the newly-created `stores` row if the subsequent `profiles` insert failed, leaving an orphaned store — fixed to delete both on failure. A nested Supabase relation select (`purchases.suppliers(name)`) was typed as an array by the untyped client when the actual PostgREST runtime shape is a single object for this to-one relationship — fixed via an explicit `.returns<T>()` type override rather than changing the (correct) runtime access pattern. (Full Supabase type generation via `supabase gen types` needs Docker/podman, unavailable in this environment — revisit if that becomes available.)

**UI/UX pass**: replaced the default monochrome shadcn theme with a blue primary accent (`oklch` values in `globals.css`, light + dark) plus a `--success` token; added a pharmacy-appropriate brand mark (Pill icon) and a user-initials `Avatar` to the header; icons throughout nav/stat-cards/quick-actions/buttons; a `Skeleton` loading state for the batches dialog; a destructive `Alert` banner on the dashboard when stock/expiry needs attention; mobile-responsive nav via a `Sheet` drawer below the `sm` breakpoint.

**Verification method**: a Playwright script drives the real dev server end-to-end each pass (admin login → create store → supplier → medicine → purchase → customer → credit sale in Billing → reports), asserting on rendered content (not just HTTP status), checking `tsc --noEmit` and `eslint` are clean, and watching for browser console errors. Test data is created with unique per-run identifiers and cleaned from the live database after each run via a small admin-client script — verified this doesn't touch pre-existing real data (a store named "Mayur" was confirmed untouched throughout).

### 2026-07-15 — Full visual redesign adopted from `New Front end design/` prototype

The entire frontend was re-skinned to match a `.dc.html` interactive prototype the user supplied (`New Front end design/RxSync App.dc.html`), replacing the previous neutral shadcn theme. New design language: warm cream/paper surfaces (`#f7f1e6` background, `#fffdf7` cards, `#e2d6bd` borders), a sage-green primary (`#4b7355`) with a "tactile" 2px solid drop-shadow on primary buttons (press-down animation on `:active`), Bricolage Grotesque for headings/numerals over a `system-ui` body font, amber/red/green semantic colors for warning/destructive/success states (added a new `--warning` token alongside the existing `--success`), and dashed (`border-dashed`) dividers between list rows instead of solid ones. Dark mode is a from-scratch warm-dark palette (deep brown-black surfaces, lightened sage green) since the prototype only specified light — not pixel-sourced from anything, designed to fit the same language.

Token system lives entirely in `globals.css` (`--background`, `--card`, `--primary`, `--warning`, `--primary-shadow`, etc., mapped through the existing `@theme` block) and `layout.tsx` (Bricolage Grotesque loaded via `next/font/google`, exposed as `--font-bricolage`). Because most of the app's components already consumed semantic Tailwind tokens (`bg-card`, `border-border`, `text-muted-foreground`) rather than hardcoded colors, retheming the token layer cascaded through nearly every page for free; the remaining work was per-component structural changes (`Button`/`Input`/`Select`/`Dialog`/`Table`/`Tabs`/`Badge` primitives) and per-page polish (dropping duplicate page-level `<h1>`s now that `AppHeader` shows the current screen's translated title via a new `HeaderTitle` client component, removing decorative icon usage that isn't in the new design, converting the Billing payment-mode `Select` to a segmented button row, rebuilding the sidebar with an "Rx" brand roundel and pinned user/sign-out block, and a full rebuild of the Login page from a two-column marketing hero down to the prototype's simple centered card).

Preserved 100% of existing functionality — Server Actions, Supabase queries, RBAC, all 3 locales (added a few new i18n keys: `Nav.customerDetail`, `Dashboard.lowStockLine`/`lowStockColumnHint`/`expiringColumnHint`, `Auth.tagline`/`noSignupNote`, reworded `Dashboard.greetingMorning/Afternoon/Evening` to drop an unused `{name}` placeholder since the new header shows the name on its own line). `next-themes` dark/light/system toggle untouched and reverified.

**Verification**: `tsc --noEmit` and `eslint` clean (one pre-existing, unrelated lint error in `preferences-form.tsx` left as-is — a `setState`-in-`useEffect` mount-detection pattern, not something this pass introduced or was asked to fix). Visually verified via Playwright screenshots (light, dark, and mobile viewport) across Dashboard, Billing, Inventory, Purchases (list + new), Customers (list + detail), Suppliers, Reports, and Settings, signed in as a throwaway owner account seeded directly via the service-role key with sample data, then deleted afterward (same pattern as the original build's verification method above) — user explicitly approved this live-DB seed/cleanup for this session. One pre-existing, unrelated hydration-mismatch console warning was found on `MedicineFormDialog`'s Base UI `DialogTrigger`+`render={<Button>}` composition (a `data-slot` attribute mismatch between server/client render passes) — not caused by this redesign (no trigger-wiring code was touched, only `className`s), dialogs open and submit correctly despite it; flagged here for future investigation rather than fixed in this pass. Admin (`/admin`) pages were code-reviewed but not screenshotted (the seeded test account was a store owner, not a platform admin, and a second throwaway admin account wasn't seeded to avoid unnecessary live-DB writes) — they use the same retheme'd `Card`/`Table`/`Badge`/`MetricCard` primitives already proven consistent across the 9 screens that were screenshotted.

## 6. Open / Deferred Items

Not decided yet, or intentionally deferred — revisit when relevant:
- Low-stock/expiry threshold defaults, invoice numbering format, exact report list — will default to sensible values during build, adjustable later.
- Subscription billing integration (Razorpay/Stripe) — deferred until monetization launches.
- Offline-first PWA support — Phase 2.
- Multi-branch-per-owner — not planned unless it comes up.
- Custom domain — after MVP is validated with pilot stores.
- GST invoice PDF generation/printing — billing currently completes the sale but doesn't produce a printable invoice yet.
- Prescription image upload (Supabase Storage) — only the text note is captured today, not an attached photo.
- Full generated Supabase TypeScript types (`supabase gen types`) — needs Docker/podman locally; worked around per-query with `.returns<T>()` where needed.
- Sale numbering is a simple per-store per-day count (documented race-condition tradeoff in the `create_sale` function comment) — fine at pilot scale, revisit with a proper sequence if concurrent billing volume grows.
