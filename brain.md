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
- React 19 · Tailwind CSS v4 · shadcn/ui built on **Base UI, not Radix** (see gotchas)
- react-hook-form + zod · recharts · date-fns · next-intl (en/hi/mr, cookie-based) · sonner
- Cream/sage design system (tokens in `src/app/globals.css`) — never drift to shadcn defaults
- Supabase project ref `epjayksrocvcafntrqdj`; migrations in `supabase/migrations/`

## Standing conventions (don't re-decide these)
- New tenant tables always get `store_id DEFAULT private.current_store_id()`.
- Sale creation only via `public.create_sale` RPC (SECURITY DEFINER, server-priced, FEFO).
- Purchases go through atomic RPCs (`create_purchase`/`update_purchase`), not multi-step client code.
- Both `unit_price` (sales) and `unit_cost` (purchases) are treated as GST-inclusive; taxable
  value/CGST/SGST are back-calculated server-side per line from each medicine's `gst_percent`
  (reverse GST calc) — never trust a client-computed total for either. **Except**: any sale
  with `sale_date` before 2026-07-16 was created by the pre-reverse-calc `create_sale`, which
  treated `unit_price` as EXCLUSIVE of GST (tax added on top). Nothing in `sales`/`sale_items`
  records which formula applied — infer it from `sale_date` before recomputing/auditing old rows.
- Only three GST slabs are valid for medical products (post 22-Sept-2025 rate card): 0% (nil/
  life-saving), 5% (standard medicines), 18% (supplements/equipment). `gstPercent` inputs are
  locked to a `<Select>` of exactly these three, not a free number — a free field previously
  let real typos (10%, 12%) into the live catalog.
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
- `DropdownMenuItem` → always `onClick`, never `onSelect` (Base UI: silent no-op).
- `Select.Value` needs an explicit `(value) => label` formatter — no auto-resolve.
- Composition uses `render={<X/>}` prop, not `asChild`.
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

## Current status (as of 2026-07-20)
Phase 1 feature set complete and verified: auth, admin store provisioning, suppliers,
inventory+batches, purchases (atomic RPC), customers+credit ledger, billing/POS (barcode
scan, FEFO, GST cart, Rx capture), reports, dashboard, invoicing with line items + reverse
GST calc. Cream/sage visual redesign applied app-wide.

Purchases now also do reverse GST calc (mirrors sales): `purchase_items.gst_percent` +
`purchases.subtotal`/`cgst_amount`/`sgst_amount` added, `create_purchase`/`update_purchase`
compute them server-side. GST% per line is now client-editable on the purchase form
(pre-filled from the medicine's catalog rate, overridable per invoice) — RPCs take it from
the item payload, not a server-side medicines lookup (migrations `20260720165819`,
`20260720175716`, applied live 2026-07-20).

Fixed two bugs in `create_sale` found during a GST audit (migration
`20260720180728_fix_create_sale_discount_guards.sql`, applied live 2026-07-20): (1) the
2026-07-13 discount/amount-paid validation guards had been silently dropped by the
2026-07-16 reverse-GST rewrite (a `CREATE OR REPLACE` that replaced the whole function) —
restored; (2) CGST/SGST weren't reduced when an invoice-level discount was applied, only
`total` was, which overstated tax on the invoice — now prorated by the discount's share of
the pre-discount total. **Lesson: a full `CREATE OR REPLACE FUNCTION` on `create_sale` or
`create_purchase`/`update_purchase` can silently drop guards added in an earlier migration
— always diff against the previous full function body, don't just bolt on the new feature.**

**Stockist/distributor feature set** (a separate 5-phase plan, unrelated to the "Phase 1"
above — that name collision is unfortunate, call this one "the stockist phases" to
disambiguate): a domain-expert review requested accounts payable to suppliers, credit
notes (sale/purchase returns), stock adjustments, nested pack sizes, a GST inclusive/
exclusive toggle, and ~10 report types. Plan at
`C:\Users\Suraj S\.claude\plans\ethereal-sniffing-scroll.md`. **Stockist Phase 1 (accounts
payable) shipped 2026-07-20**: `suppliers.payable_balance` + `supplier_payable_transactions`
ledger (identical guard/apply-trigger shape to the customer credit system — see the gotcha
above), `purchases.amount_paid`, an Amount Paid field on the purchase form, and a new
Supplier detail page (`suppliers/[id]/page.tsx`) mirroring the Customer detail page.
Verified with a live multi-edit test (create → edit → edit → payment → delete), which is
what caught the reversal-summing bug documented above before it shipped broken.
Remaining stockist phases (2–5: stock adjustments, credit notes, nested pack size + GST
toggle + customer area, reports) not started yet.

**Open/deferred** (full list: SPECS.md §6): GST invoice PDF export, prescription image
upload to Storage, offline PWA, subscription billing, multi-branch — none started.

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
├── check.js, patch.py, patch2.py   ad hoc one-off scripts (not part of the app)
├── components.json, eslint.config.mjs, next.config.ts, postcss.config.mjs, tsconfig.json
├── package.json / package-lock.json, skills-lock.json, .env.example
│
├── messages/                en.json, hi.json, mr.json  (next-intl translation catalogs)
│
├── supabase/
│   ├── config.toml
│   └── migrations/          18 files, chronological, never hand-edit live schema:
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
│       20260720192221_supplier_payable_ledger.sql       (stockist Phase 1)
│       20260720194457_fix_supplier_payable_reversal.sql  (stockist Phase 1 bugfix)
│
└── src/
    ├── proxy.ts              Next 16's middleware.ts equivalent (renamed per framework convention)
    │
    ├── app/
    │   ├── page.tsx, layout.tsx, globals.css, favicon.ico
    │   ├── login/            page.tsx, login-form.tsx
    │   ├── admin/            platform-admin area
    │   │   ├── page.tsx, layout.tsx, admin-sidebar.tsx, analytics-charts.tsx
    │   │   ├── add-store-form.tsx, edit-store-dialog.tsx, reset-password-dialog.tsx
    │   │   ├── store-list-client.tsx, store-row-actions.tsx
    │   │   ├── announcements/   page.tsx, add-announcement-dialog.tsx, announcement-list-client.tsx
    │   │   └── stores/          page.tsx, impersonate-button.tsx
    │   └── dashboard/        store-scoped app
    │       ├── page.tsx, layout.tsx, announcement-banner.tsx, impersonation-banner.tsx
    │       ├── billing/         page.tsx, billing-client.tsx
    │       ├── inventory/       page.tsx, medicine-form-dialog.tsx, medicine-row-actions.tsx,
    │       │                    batches-dialog.tsx, inventory-search.tsx
    │       ├── purchases/       page.tsx, new-purchase-form.tsx, purchase-row-actions.tsx,
    │       │                    new/page.tsx, [id]/edit/page.tsx
    │       ├── customers/       page.tsx, customer-form-dialog.tsx, record-payment-dialog.tsx,
    │       │                    [id]/page.tsx
    │       ├── suppliers/       page.tsx, supplier-form-dialog.tsx, supplier-row-actions.tsx,
    │       │                    record-supplier-payment-dialog.tsx, [id]/page.tsx
    │       ├── sales/           [id]/invoice/page.tsx, [id]/invoice/print-button.tsx
    │       ├── reports/         page.tsx, reports-client.tsx
    │       └── settings/        page.tsx, profile-form.tsx, password-form.tsx,
    │                            preferences-form.tsx, store-form.tsx
    │
    ├── components/
    │   ├── app-header.tsx, dashboard-nav.tsx, header-title.tsx, language-switcher.tsx,
    │   │   metric-card.tsx, page-intro.tsx, sales-trend-chart.tsx, sign-out-button.tsx,
    │   │   theme-provider.tsx, user-nav.tsx
    │   └── ui/                shadcn/Base UI primitives (rethemed): alert(-dialog), avatar,
    │                          badge, button, card, checkbox, dialog, dropdown-menu, input,
    │                          label, select, separator, sheet, skeleton, sonner, switch,
    │                          table, tabs, textarea
    │
    ├── lib/
    │   ├── actions/            Server Actions — admin(-stores), announcements, auth, billing,
    │   │                      customers, locale, medicines, purchases, reports, settings,
    │   │                      stores, suppliers, ui
    │   ├── auth/                get-profile.ts
    │   ├── supabase/            client.ts, server.ts, admin.ts (service-role, admin-only)
    │   ├── utils.ts, validators.ts
    │
    ├── hooks/                   use-auto-close.ts
    └── i18n/                    config.ts, request.ts
```

**Skills:** `.agents/skills/` (source, symlinked into `.claude/skills/`) holds vendored
reference material — `frontend-design`, `supabase`, `supabase-postgres-best-practices`,
`vercel-react-best-practices`, `webapp-testing`, `find-skills`. Don't enumerate their
contents here; consult a specific skill file only when doing work it covers.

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
