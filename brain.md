# RxSync Brain File 🧠

Current-state snapshot so an agent gets oriented from this one file instead of Glob/Grep/Explore sweeps.
**Not a log.** The story of how things got here is in `BRAIN_HISTORY.md` (large: grep it, never read it whole; the full
pre-cleanup version of this file is the last section there, "Snapshot of brain.md before the 2026-11-18 cleanup").

## Protocol (every prompt)
1. Read this file first. Trust it for stack, architecture and file locations; don't re-verify with ls/Glob.
2. Work with targeted Read/Edit on the files involved. Use the map at the bottom instead of exploring.
3. A change that makes a line here stale (route, component, action, migration, gotcha, status) → edit that line in
   the same turn. Small diff. Narrative goes to `BRAIN_HISTORY.md` (newest at the bottom), not here.
4. Decision-worthy changes (the *why*) also get one line in `SPECS.md`'s Decision Log.
5. Before touching any Next.js API read `AGENTS.md` (Next 16 has real breaking changes). Docs: `node_modules/next/dist/docs/`.

## What RxSync is
Multi-tenant SaaS pharmacy management for Indian medical stores. One platform admin onboards store owners as tenants;
shared Postgres schema, `store_id` + RLS isolation. Scope source of truth: `AppPrompt`.

## Stack
- Next.js 16 (App Router, TS, `src/`, `proxy.ts` = middleware) on Vercel · React 19 · Tailwind v4
- Supabase (Postgres/Auth/Storage), project ref `epjayksrocvcafntrqdj`, migrations in `supabase/migrations/` (116, all applied live as of 2026-12-02)
- shadcn/ui on **Base UI, not Radix** (gotchas below) · react-hook-form + zod · recharts · date-fns · sonner
- next-intl en/hi/mr (cookie-based; `messages/*.json`). hi/mr for most screens since Oct 2026 are machine-written, need native review.
- Firebase JS SDK only for the Google Sign-In popup, bridged into Supabase Auth via `signInWithIdToken` (`auth.users` stays the one identity source).
- Lazy-loaded client libs (dynamic `import()` inside the handler, never top-level): jspdf + **html2canvas-pro** (the -pro fork parses Tailwind v4's oklch), exceljs/xlsx/papaparse (`lib/import/`), @zxing (barcode, mobile only), `heic2any` (iPhone `.heic` → JPEG in `scan-bill-panel.tsx`).
- Purchase Bill OCR/Vision (`api/purchases/scan-bill/route.ts`, `lib/purchase-bill-scan.ts`, `purchases/scan-bill-panel.tsx`, `purchases/scanned-items-preview.tsx`): uploads up to 4 staged pages or 1 PDF (≤ 4 MB). **Free OCR first** (`lib/bill-ocr/read.ts`: sharp → blue-pen marks removed (only when blue is a minority of the ink) → adaptive threshold + table-line erase (printed column lines kept as column borders, `VRule`) + upscale to 3000px → tesseract.js PSM 11, then a second "cell" engine (PSM 7, digits only) re-reads Qty/Free and any empty money cell; two worker singletons, 25 s budget. `lib/bill-ocr/parse.ts`: pure, finds the item table by its header words for any column order (garbled header word = `other` column, a lone one becomes Qty), borders = printed column lines else midpoints, joins tilted half-rows, ignores pen-tick tall boxes, totals = nearest amount right of each label (bent paper), GSTIN repaired only if the checksum passes; tested by `scripts/test-bill-ocr.cjs` (real-photo failure cases). Real Sadhana phone photo: verified in ~8 s locally). OCR result used ONLY if `verified`: every row qty×rate=amount (paise tolerance; qty may be solved as amount÷rate only if exact), rows add up to the printed net (sets GST-inclusive), row GST % explain the printed tax (one unreadable GST % may be solved to a real slab). `namesDoubtful` (name cut short / low-confidence / case-mixed) + AI key → AI read, `mergeAiNames` takes only names/blank text fields when its rows line up amount-for-amount (`source: "ocr+ai"`); `notABill` → 422 at once; else Gemini Flash (`@ai-sdk/google` + `ai` v7 `Output.object` wrapping `{isSupplierBill, isEnglish, bill}`, `OPEN_ROUTER_API_KEY` fallback) → `notABill` / `notEnglish`; no key → `unclearPhoto`. PDFs skip OCR (AI only). Response has `source: "ocr" | "ai"`. `next.config.ts` lists tesseract runtime files in `outputFileTracingIncludes` for this route (worker loads from a file path the bundler can't follow) — keep it in sync if tesseract.js is upgraded. `maxDuration` 60. `scan-bill-panel.tsx` stages pages with thumbnails, quarter-turn canvas Rotate, Remove, and "Add page N" before sending ("Pages" goes back to edit & re-read). Auto-matches supplier (`GSTIN → phone → normalized name`, or creates on save), auto-detects GST-inclusive vs exclusive, flags math mismatches & blank OTC batch/expiry (`1-click NA + 3y`), checks duplicate `(supplier, invoice_number)`, and lets unmatched items create new medicines inline before `create_purchase`. Entry points: Purchases list, supplier page (keeps that supplier if the bill matches nobody), home Stock In tile camera icon (`?scan=1`). Phone camera = one photo per pick, photos are shrunk one at a time. `prepareScannedPurchaseEntities` returns what it already created even on failure (form keeps it, retry makes no duplicates); name/invoice `ilike` lookups escape `%`/`_`. Before Apply, `scanned-items-preview.tsx` lists every line (phone cards / desktop table), `computeScanTotals` checks the lines against the printed bill total (±₹1 round-off), and `convertPackLineToUnits` offers a 1-tap strip→tablet toggle (qty×pack, rate÷pack, MRP÷pack). Without an AI key clean bills still read via free OCR; unclear ones show "unclearPhoto".
- Server-side .xlsx: exceljs (`dashboard/backup/export/route.ts`, `dashboard/reports/gstr1/route.ts`).
- Assistant (**no AI**, since 2026-11-24): `components/chat-widget.tsx` answers every message locally. `lib/chat-offline.ts` = keyword intent parser (en + romanised/Devanagari hi/mr) + canned help/how-to/page-info/nav text; `lib/chat-answers.ts` = IST period ranges, spelling-tolerant matching, markdown formatters, follow-up buttons (`npm run test:chat-offline` runs both test files). Data comes from read-only `lib/actions/chat-quick-data.ts` (tool-card outputs shaped like the old AI tools so `chat-tool-result.tsx` renders them; newer answers are markdown: sales by period, payment split, medicine batches, customer bills). Unmatched text → tried as medicine, then customer, else a "try these" reply + `recordChatMiss` → `public.record_chat_miss` (table `chat_misses`, migration 20261124150000, platform-admin read) → `/admin/chat-misses`. History saved via `saveChatHistory`. `app/api/chat/route.ts` (Gemini/OpenRouter) still exists but nothing calls it. Shortcuts: `Alt+A` / `Ctrl+/`. New phrasing = add a rule + a test line. Chat markdown lists need `- ` bullets (a `•` line is a paragraph).
- Email: Gmail SMTP via nodemailer (`lib/email.ts`, `GMAIL_APP_PASSWORD`, ~500/day cap). Supabase's own mail templates are not used. Customer-facing address **`support.rxsync@gmail.com`** everywhere; never a personal address.
- Fonts self-hosted (`src/fonts/*.woff2`, `next/font/local`): `next/font/google` broke Vercel builds.
- Design: **slate/emerald tokens** in `src/app/globals.css` (Inter). Never drift to shadcn defaults or the old cream/sage hexes. Amber callouts use explicit `amber-*` classes (the `warning` token is brownish). Brand lockup only via `components/brand-logo.tsx`.

## Owner actions pending (surface these, don't do them unasked)
- Daily integrity workflow is inert until the read-only role (`scripts/sql/create-readonly-role.sql`) + repo secret `INTEGRITY_DB_URL` exist.
- Separate QA Supabase project (owner will do later). Then: apply all migrations to it, add the 4 `QA_*` secrets → `.github/workflows/db-tests.yml` starts running the money-path DB tests.
- Backups: WAL archiving runs, but whether a restore is possible on this plan is **not verified**.
- Native review of hi/mr strings (mechanical check 2026-12-02: no missing keys or broken placeholders; wording unreviewed).
- Migrations written on 2026-12-07 and **NOT yet applied** (owner decides): `20261207120000_purchase_bill_photos.sql` (`purchase-bills` private bucket + `purchases.bill_files`) and `20261207130000_block_staff_below_cost.sql` (block staff below-cost sales inside `create_sale`). Below-cost (counter warning `src/lib/billing-cost.ts` + that migration): `purchase_price` includes GST when its purchase was "rates include GST" (the default), so compare GST-inclusive selling rate vs cost for those batches (basis = batch's latest `purchase_items` → `purchases.is_gst_inclusive`; unknown = inclusive). Salesman visit (`/dashboard/suppliers/[id]/visit`) ties a batch to the supplier of its own purchase bill (`purchase_items.batch_id`), falling back to the medicine's last supplier.

## Money & data rules (don't re-decide these)
- **Sales only via `public.create_sale`** (SECURITY DEFINER, server-priced, FEFO). The one client-supplied price: an optional per-line `unit_price` (rate changed at the counter, this bill only), which create_sale requires to be > 0 and caps at the batch MRP; omitted = `medicines.selling_price`. The cart sends it only when it differs from `CartItem.listPrice`. `edit_sale` takes the same optional `unit_price` per line (existing line: capped at the MRP it was billed with; new line: batch MRP); its revision `changes` record `old_price`/`new_price` and a rate-only edit counts as a change (migration 20261202130000). **Purchases only via `create_purchase` / `update_purchase` / `delete_purchase`.** Never multi-step client writes.
- `unit_price` (sales) and `unit_cost` (purchases) are GST-INCLUSIVE; taxable/CGST/SGST are back-calculated per line from `gst_percent`. **Except sales before 2026-07-16 00:00 UTC**, which stored `unit_price` EXCLUSIVE of GST. Nothing on the row records which: branch on the date. TS: `isOldPricingEra()` in `lib/gst-calculations.ts`; SQL: `private.is_old_pricing_era()` / `private.pricing_era_cutover()` (migration 20261118120000, applied live 2026-11-18; used by create_sale_return, edit_sale, daily_summary_data — no function carries the date literal any more). Any new money code must branch on this. Lesson that created the rule: when a phase adds a pricing-mode split, audit every earlier phase that recomputes money from the same columns.
- Purchases: `create_purchase_return` branches on `purchases.is_gst_inclusive`. `medicine_batches.purchase_price` = `unit_cost * (1 - discount%)` (net of Dis %, the COGS basis); scheme % is NOT netted (schemes are `free_quantity`).
- **Purchase header formula** (from 2026-08-07): `purchases.total = sum(line_total * (1 - scheme%/100))`; older ones = plain sum of `line_total`. Removing/changing a line changes the header by its scheme-adjusted value. Validate any money formula against untouched rows before applying it.
- Free items: `create_sale` deducts `quantity + free_quantity` from stock, revenue/GST from `quantity` only. COGS = `(quantity + free_quantity) * purchase_price` (a negative line margin on "5+1 free" at ~11% markup is real, not a bug).
- Checkout discount: `create_sale_return` prorates `discount_ratio = discount_amount / (total + discount_amount)` into refunds (both eras).
- Split payment / round-off: `sales.cash_portion` (cash part of a UPI split; mode stays `upi`), `sales.round_off` (cash only; total = taxable + GST + round_off). Every collections view uses `lib/payment-split.ts`. Client billing total rounds per line like the DB.
- Balances: `customers.credit_balance` (+ = customer owes, − = advance) and `suppliers.payable_balance` (+ = store owes) change ONLY through an AFTER INSERT trigger on their ledger tables; direct UPDATE is blocked. Correct with a new `type='adjustment'` row; never edit/delete ledger rows. Reversing what a sale/purchase contributes = sum ALL its ledger rows (not one type). Test edit-edit-delete sequences for any ledger-backed RPC.
- Opening balances: `set_customer_opening_balances` / `set_supplier_opening_balances` (set the FULL balance, write the delta, idempotent); imports carry `import_batch_id` and can be undone (`undo_*_import`). `id` columns are GENERATED ALWAYS: never `upsert(..., {onConflict: "id"})`.
- Only GST slabs 0 / 5 / 18 % are valid (post 22-Sep-2025); `gstPercent` inputs are a locked Select.
- **Billing gate is enforced in the DB**: `private.store_in_good_standing()` + trigger `private.enforce_store_good_standing()` on every tenant business table (chat_conversations, customers, customer_credit_transactions, expenses, medicine_batches, medicines, profiles, purchases, purchase_returns, sales, sale_returns, stock_adjustments, suppliers, supplier_payable_transactions, and newer tenant tables). Not on audit_logs / feedback / stores. New tenant tables: `store_id DEFAULT private.current_store_id()`, RLS, this trigger, and `revoke ... from public, anon` on any new RPC.
- Deactivated team members: `private.current_store_id()` / `current_role()` return null when `profiles.is_active` is false; deactivating also bans the auth user.
- A medicine with stock can't be deactivated (trigger); `bulk_update_medicines('deactivate')` skips them.
- Trial: 14 days counted from the FIRST BILL but never starting later than day 7 (`lib/trial-clock.ts`, set via `after()` with service role in `checkout()`).
- **Store day = India day.** The DB runs in UTC: never `current_date` / `now()::date` / `toISOString().slice(0, 10)` for a store-day comparison (expiry, "today"). SQL: `private.store_today()`; TS: `todayKeyIST()` in `lib/date-utils.ts`. (UTC let a batch that expired yesterday be sold, FEFO-first, 00:00-05:29 IST.)
- Document numbers INV- / RET- / PRET- / SRET-`YYYYMMDD`-NNNN (India date) come only from `private.next_daily_doc_number(kind, store)`: per-store advisory lock, skips taken numbers, widens past 9999. `create_sale(..., p_client_request_id)` is idempotent: the id goes in the same INSERT behind a per-request lock (billing retries reuse it). Migration 20261124120000.
- **One company, one spelling** (`lib/company-names.ts`, `test-company-names.cjs`): `companyKey` ignores case, punctuation, spacing, "M/s" and trailing "Pvt Ltd/Ltd/Limited/…". create/update/import medicine reuse the store's existing spelling for the same key (most used wins; an edit excludes its own row), saving the EXACT stored text via `storedSpelling` (reports group by stored text; 7 live values carry stray spaces, e.g. store 137 "Himalaya Nutravedics␠" ×32). Merge matches stored values by their tidied form and updates by id. Likely typos are only SUGGESTED (`components/company-input.tsx`: dropdown + "did you mean"), never auto-changed. Its company list is a 60s module cache (failures not cached); call `invalidateStoreCompaniesCache()` after any client save that changes company names (medicine form, Fix names merge). Bulk import pages ALL the store's medicines (`fetchAllRows`): company tally + barcode clash check include inactive rows (barcode index covers all rows), name-duplicate match is active-only. Inventory shows a notice + "Fix names" (`TidyCompaniesDialog`; user-facing word is "Fix", not "Tidy") (merge via `mergeCompanyNames`, editors only, audit-logged) when `findDuplicateGroups` finds any.
- **Return to Supplier** (`/dashboard/suppliers/return`, `lib/supplier-return.ts`, `actions/supplier-returns.ts`): any in-stock batch (opening stock too, no purchase needed) → ONE credit note `supplier_returns`/`supplier_return_items` (SRET-) via `public.create_supplier_return` only: locks batches, decrements stock, credit/unit defaults to net cost + GST (overridable), supplier balance down via a ledger 'adjustment' row, audit `supplier_return.created`. Groups: expired / ≤90 days / not sold in 90 days / other. Note page `credit-notes/supplier/[id]`; listed in Reports > Credit Notes ("Return to Supplier"); counted with purchase returns in the stock statement; in the backup export. Any new function that deletes/moves medicines or batches must also move `supplier_return_items` (FK, no cascade).
- Edit Bill new lines start at min(price, batch MRP) and always send `unit_price`. `sales.round_off` is reset by the `sales_split_round_guard` trigger whenever total changes, and (from 20261202150000) whenever subtotal / discount / GST change, so edit_sale needn't touch it; Edit Payment and Cancel keep it.
- The counter never starts a line above the batch MRP: `capAtMrp` in billing-client sets the rate to the MRP (shows "was ₹…") when a medicine's price exceeds it, instead of create_sale refusing the bill.
- Pagination: PostgREST returns max 1000 rows silently. Anything that must be complete uses `lib/supabase/fetch-all.ts` with a total order (`.order("id")` last).

## GST exports
- **GSTR-1** (Reports > GST tab, and a button on Accounts > GST working paper): one engine `lib/gstr1.ts` (pure, `npm run test:gstr1`) + loader `lib/gstr1-data.ts` (IST periods, paged reads, own store only, any failed read throws). Outputs offline-tool sheets b2b / b2cs / cdnr / hsn(b2b) / hsn(b2c) / docs + Checks + Summary + GSTR-3B 3.1. Amounts come from each bill's STORED header split over lines by weight (same method as `lib/gst-summary.ts`), so they reconcile with the registers to the paisa (verified on live data 2026-11-18).
  - B2B = customer has a valid GSTIN. IGST is charged only when store and customer GSTINs are in different states, so unregistered sales are always intrastate B2CS and B2CL can't occur. Walk-in credit notes net into B2CS at the same rate; B2B credit notes go to CDNR.
  - Never guess: missing/invalid HSN (must be 4/6/8 digits), missing store GSTIN, IGST bill without customer GSTIN, tax type vs GSTIN-state mismatch, negative B2CS → `checks`. UQC is always `NOS-NUMBERS`. Dates `dd-mmm-yyyy` IST with fixed month names (ICU writes "Sept").
  - Workbook: `GET /dashboard/reports/gstr1?period=2026-11|2026-Q3` (audit `gst.gstr1_exported`). CSV/preview per table: `getGSTRReportCSV(type, period)` in `lib/actions/reports.ts`. There is deliberately **no portal JSON export** (the old one filed B2B as B2C and had a hard-coded fallback GSTIN); the offline tool generates the JSON from the workbook.
- Accounts > GST working paper (`accounts/gst-export`, `lib/gst-summary.ts`): registers + rate-wise summary net of credit notes. Not a filed return.

## Error watching
- First-party error log `public.error_logs` (Sentry was removed: it slowed cold starts), viewed at `/admin/errors`, deduped by fingerprint, rate limited (`lib/error-log.ts`).
- Sources: `instrumentation.ts` `onRequestError` (server crashes), `app/error.tsx` + `global-error.tsx` → `reportClientError` (browser crashes), and **`lib/supabase/watched-fetch.ts`**: the server + admin Supabase clients use it as `global.fetch`, so every UNEXPECTED PostgREST failure (missing column/function, 22xxx, 23502, timeouts, 5xx, unreachable) is logged after the response even when an action turned it into "saveFailed". Expected ones (P0001 business rules, 42501, 23505, 23503, 23514, PGRST116, 401) are not. Rules in `lib/db-error-watch.ts` (`npm run test:db-error-watch`).
- Money-path actions call `reportUnmappedRpcError(rpc, error)` on their last-resort branch: logs a P0001 message the UI has no friendly text for.
- The admin daily brief email shows "App errors: N new yesterday · M open".
- Browser crashes are classified first (`lib/client-error-kind.ts`, `test-client-error-kind.cjs`): a stale chunk after a deploy ("Failed to load chunk") reloads the page once (sessionStorage guard, 2 min) instead of logging; a dropped connection ("Load failed", "Failed to fetch") shows the retry screen but isn't logged. Only "app" errors reach error_logs.

## Checks & tooling
- `npm run test:pure` (all DB-free tests, CI) · `npm run test:db` (the 9 DB tests listed in `scripts/_db-test-list.cjs`, which also names the QA stores two of them need: the runner creates those before the test and always removes them after; **refuses the production project** unless `ALLOW_PROD_DB_TESTS=1`; each can still run alone via its own npm script) · `npm run db:status` (repo vs live `schema_migrations`) · `npm run check:integrity` (read-only live data report: balances vs ledgers, negative stock, duplicate sale numbers, price > MRP, purchase headers vs lines, orphaned FK rows, leftover QA stores).
- CI: `ci.yml` (tsc + test:pure + `eslint --quiet`, no secrets) · `integrity.yml` (daily, inert until `INTEGRITY_DB_URL`) · `db-tests.yml` (inert until `QA_*` secrets, refuses the prod ref).
- Lint: 0 errors, ~86 warnings (fix the ones in files you touch). Six deliberate `eslint-disable-next-line ... -- reason` exemptions. Form state `fields` = `formFields(formData)` from `lib/utils.ts`.
- `tsc` killed by low memory prints nothing (looks clean): redirect to a log and check `$?`.
- Migrations: `node scripts/apply-migration.cjs <file> [--dry-run]` (additive-only guard: a DELETE needs a WHERE before its `;`; records in schema_migrations) or `npx supabase db push --db-url "$SUPABASE_DB_URL"`. A real prod schema change: surface it, don't push unprompted. Some old migrations were applied outside the CLI: verify the live schema before assuming. Test risky migrations in a rolled-back live transaction first (precedent: 20261112110000, 20261118120000).
- QA store: `scripts/qa/store.cjs up|down|down-all`. Platform-admin QA users need `set local session_replication_role = replica` to insert/delete their profile; their logins write audit_logs rows to delete. Test announcements must use `audience='stores'` + `target_store_ids` (the DB is live).
- Live-test cleanup: deleting a store can fail SILENTLY on FK order (check `.error`). Delete sales/purchases/returns/adjustments/ledgers (and their item tables) before the store.
- DB test harnesses (`test-checkout-split-roundoff.cjs`, `test-opening-actions.cjs`) load real action files with shims: any new server-only import in an action (e.g. `watched-fetch`) needs a shim there, or the test dies on `Cannot find module 'server-only'`.
- DB tests that replay a migration inside their transaction (`test-split-roundoff`, `test-store-day-numbering`) must also replay every LATER migration that redefines the same function, or they leave a stale overload. DB tests borrow an owner of a store in good standing (a lapsed store's writes are refused by the billing gate).
- `pg` (node) turns timestamptz into a JS Date and drops microseconds: select `updated_at::text` when it is compared back (optimistic-lock RPCs).
- **Another AI tool also edits this repo.** Check `git diff` before assuming a change was yours; don't revert theirs.
- **Never `git push`** — Suraj pushes manually.

## UI conventions
- Base UI: `DropdownMenuItem` → `onClick` (never `onSelect`); compose with `render={<X/>}` (no `asChild`); `Select.Value` needs an explicit `(value) => label`.
- `"use server"` files export only async functions (types are fine). Shared zod schemas live in `lib/validators.ts`.
- `PaginationBar` is a client component: from a Server Component pass `prevHref`/`nextHref` strings, never a function.
- Dialogs: `w-[95vw] sm:max-w-xl md:max-w-2xl` (up to `lg:max-w-5xl`), `max-h-[88dvh]`, pinned header, scrolling body, sticky footer. Tables inside dialogs get a phone card list (`block sm:hidden`). Numeric inputs set `inputMode`.
- Every dashboard table sits in `overflow-x-auto`; action bars `flex-wrap`; the main column has `min-w-0` (iPad sidebar is 224px). Fixed bottom bars add `env(safe-area-inset-bottom)`.
- One back button per detail page: the header arrow (`components/header-title.tsx`, `getParentRoute` + `renderTitle`); new detail/form routes need entries there.
- A4 printables: fixed 794px `a4-print-sheet` + `@page { size: A4 portrait; margin: 8mm }`; never `print:w-full`. Tax invoice paper `?paper=a4|a5|a5p` (cookie `rx_invoice_paper`, `invoice/paper.ts`): All three options (A4 too, class `invoice-a4-fill`) set ONLY the orientation (`@page { size: landscape|portrait }`): Chrome prints on the printer's paper and ignores a named A5 size, so a fixed A5 bill came out small in a corner of A4 (2026-12-08). @page margin 0 (so Chrome's date/URL headers never print) + body padding `--print-pad` (8mm A4 / 5mm A5, `box-decoration-break: clone`). In print the sheet scales to the usable page (100vw/100vh minus 2 x pad): `zoom: calc((100vw - 2px) / W)`, `min-height: calc(W * (100vh / 100vw) - 6px)`, W = 1060px landscape (9 items + footer fit one page) / 794px portrait; fallback plain zoom 0.8 / 0.65 for browsers without typed calc. Every page footer: `@page` bottom margin box "INV-… · Page N of M" (7mm bottom margin; also keeps Chrome's own footer out). Long bills: `fitsOnePage()` in `invoice/paper.ts` (line estimate, safe-side caps: 9 lines landscape / 17 portrait) -> `.invoice-flow` = plain page-by-page print (no stretch; the flex stretch overlapped totals onto rows across pages), header row repeats, rows + the totals/signature block (`break-inside-avoid`) never split; hooks `data-inv=body|items|filler`. Items table is `table-fixed` and product names wrap, so GST% / Amount never spill past the border. Bills with money owed (`billAmountDue`) print RECEIVED + BALANCE DUE under the grand total (A4) / BALANCE DUE under Paid (thermal, Paid then = net − due so the two add up); counted as 1 extra line in `fitsOnePage`. Payment QR: A4 size 112px, side text black in print (qrcode's SVG already has crispEdges; don't add it again). Thermal receipt `?roll=80|58` (cookie `rx_receipt_roll`): NO @page size ("80mm auto" is invalid CSS; the roll printer's paper decides), content capped at 72mm / 48mm. Shared server/client constants go in a plain module, never a "use client" file.
- Dashboard home: desktop (`lg:` and up) = `desktop-dashboard-client.tsx` + `app/dashboard/components/*`; phones/tablets = `components/dashboard/*`. **Keep the two in separate files.** A store that never billed gets a first-run welcome instead. Pure maths in `lib/dashboard-desktop.ts`, `lib/dashboard-counter.ts`, `lib/expired-shelf.ts`.
  - "Expiring" counts are 0..N days only; already-expired in-stock batches get the shared red `components/expired-shelf-alert.tsx` (both layouts, above everything; cost value only for cost roles and only when every batch has a cost). Disposal button for `canWriteCompliance` roles.
  - Desktop KPI row = 5 cards (sales + today's profit, stock, expiry, udhaar, supplier payables with an owed/owe balance bar): 2 cols → 3 from `@[44rem]` → 5 from `@[72rem]`, sales spans 2 until 5. Phone KPI deck = 4 tiles, 2×2 → 4 from `sm`.
  - Today's profit: `loadTodayMargin` (`lib/dashboard-today-margin.ts`, React `cache()`d: phone chip + desktop line share one read).
  - Auto-refresh: exactly ONE `<DashboardAutoRefresh>` per page (5 min while visible, on return after >1 min); `<DashboardUpdatedStamp>` shows the time in both layouts (`components/dashboard-live-refresh.tsx`).
  - First-run checks are `select id limit 1` existence reads, not exact counts. `.limit()` goes last (filters can't follow it).
- Unlayered CSS beats Tailwind classes; touch-target rules live in `@layer base`. Animations respect `prefers-reduced-motion`.
- Phone menu: header hamburger dispatches `OPEN_MENU_EVENT` (`lib/menu-events.ts`); bottom bar = Dashboard / Billing / Inventory / Customers.
- Full generated Supabase TS types are unavailable (needs Docker): use `.returns<T>()` per query.

## Project map
Tracked files, excluding `node_modules/`, `public/`, `New Front end design/`, vendored skill docs (`.agents/skills/`, mirrored to `.claude/skills/`).

```
Root     AGENTS.md (Next 16 warnings) · SPECS.md (decision log) · AppPrompt (spec) · BRAIN_HISTORY.md (history, grep only)
         package.json · next.config.ts · eslint.config.mjs · components.json · .env.example · messages/{en,hi,mr}.json
.github/workflows/  ci.yml · integrity.yml · db-tests.yml
supabase/migrations/  108 files, chronological (`ls` for the list; `npm run db:status` for applied state)
scripts/  test-*.cjs (pure tests; DB ones listed in _db-test-list.cjs) · run-pure-tests · run-db-tests · _ts-load (TS loader)
          db-status · check-integrity · apply-migration · qa/store · sql/create-readonly-role.sql · gen-insights-registry
          merge-i18n-staging · load-*-catalog (shared drug catalog loaders; data/*.tsv)

src/proxy.ts            auth/session gate (Next 16 middleware)
src/instrumentation.ts  onRequestError → error log
src/app/
  page.tsx (landing) · login · signup · verify-email · forgot-password · reset-password · onboarding · accept-terms
  session-conflict · trial-ended · account-suspended · terms · privacy · faq · marg-alternative · hi · mr (SEO) · llms.txt
  pay/[token] (public UPI pay link) · subscription-receipt/[id]
  api/  chat · cron/daily-summary · cron/daily-ops · razorpay/{create-order,quote,verify-payment,reconcile,webhook}
  admin/  (platform admin) stores, stores/[id] (+export), payments, health, analytics, emails, errors, chat-misses, feedback,
          announcements, audit-logs, catalog, system
  dashboard/  page.tsx (home) · billing · inventory (+opening-stock, stock-count, labels, gst-check) · purchases (new, [id]/edit)
          sales/[id]/{invoice, invoice/receipt, edit} · credit-notes/{sale,purchase,supplier}/[id]
          customers ([id], [id]/receipt/[txId], import, opening-balances, promises, birthdays, feedback, health-services)
          suppliers ([id], [id]/visit, import, opening-balances, return) · outstanding · ledger · daily-collection · gross-profit · expenses
          reports (+ gstr1/route.ts workbook) · accounts/{cash-book, cheques, gst-export, payables}
          orders (shortbook, reorder, purchase orders) · refills · digest · insights/{abc, dead-stock, doctors,
          expense-trends, expiry-markdown, margins, profit-loss, valuation} · compliance/{schedule-register,
          pharmacist-log, narcotics, licences, fridge-log, disposal} · activity (owner audit log) · backup (+export)
          settings (+export) · feedback
src/components/  ~66 shared components (app-header, dashboard-nav, chat-widget, brand-logo, party-import-client,
          searchable-*-select, whatsapp-share-button, invoice-share-dialog, barcode-scanner-dialog, ...)
          ui/ (Base UI primitives) · dashboard/ (phone home) · landing/ · auth/
src/lib/
  actions/  server actions, one file per area (billing, purchases, sale-returns, purchase-returns, sale-edit,
            stock-adjustments, corrections, customers, customer-import, suppliers, supplier-import, reports, accounts,
            orders, compliance, medicines, settings, team, signup, auth, admin*, error-log, ...)
  supabase/  server.ts · admin.ts (service role) · client.ts (browser) · fetch-all.ts · watched-fetch.ts
  gstr1.ts + gstr1-data.ts (GSTR-1) · gst-summary.ts (working paper) · gst-calculations.ts (era rule) · gst-states.ts
  error-log.ts + db-error-watch.ts · payment-split.ts · sale-edit.ts · trial-clock.ts · month-utils.ts · validators.ts
  pure maths per feature: stock-insights, profit-loss, margins, doctors, ageing, reorder, cash-book, cheques, payables,
            promises, birthdays, digest, anomalies, health-score, targets, month-review, opening-stock, ...
  auth/ (get-profile, account access) · import/ (spreadsheet parsing, column matching) · daily-summary/ · renewals/
  admin-digest/ (admin daily brief) · abandoned-payment/ · firebase/ · email*.ts · invoice-pdf.ts · receipt-pdf.ts
src/hooks/  use-auto-close · use-is-mobile-device · use-pagination
src/i18n/   config.ts · request.ts
```

## Token-saving rules
- Don't re-read SPECS.md or BRAIN_HISTORY.md unless the task needs the history; grep them.
- Don't grep `node_modules/next/dist/docs/` speculatively — only for an API you're about to use.
- Read only the section you need of large files (offset/limit). Prefer Edit over Write.
