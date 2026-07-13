# RxSync — Project Specs & Decision Log

This file is the living record of what RxSync is, the decisions behind it, and what's been built so far. Update it whenever a meaningful decision or milestone happens — this is not a one-time doc.

## 1. What RxSync Is

A multi-tenant SaaS pharmacy management platform for the Indian market. One admin (the platform owner) onboards independent medical store owners as tenants; each store gets its own isolated data (inventory, billing, customers, suppliers) inside a shared database, gated by Row-Level Security.

Full original functional/nonfunctional requirements and AI-assisted build plan: see [AppPrompt](AppPrompt) (source design doc this project is built from).

## 2. Decision Log

Newest first. Each entry: date, decision, why.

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
