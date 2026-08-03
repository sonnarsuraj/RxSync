# RxSync — Project Specs & Decision Log

This file is the living record of what RxSync is, the decisions behind it, and what's been built so far. Update it whenever a meaningful decision or milestone happens — this is not a one-time doc.

## 1. What RxSync Is

A multi-tenant SaaS pharmacy management platform for the Indian market. One admin (the platform owner) onboards independent medical store owners as tenants; each store gets its own isolated data (inventory, billing, customers, suppliers) inside a shared database, gated by Row-Level Security.

Full original functional/nonfunctional requirements and AI-assisted build plan: see [AppPrompt](AppPrompt) (source design doc this project is built from).

## 2. Decision Log

Newest first. Each entry: date, decision, why.

### 2026-08-03 — Adversarial/negative-scenario pass on the Excel import, found and fixed 3 real gaps

Asked to specifically check more negative scenarios on the just-built importer. Wrote two adversarial harnesses (pure-logic + full file-parser, the latter using real `File`/`Blob`/`exceljs` objects under `node --experimental-strip-types`) covering: Infinity/overflow numbers, a 50,000-char name, whitespace-only names, SQL/HTML-shaped names, a >20MB file, a corrupted `.xlsx`, an empty/header-only `.csv`, a UTF-8 BOM-prefixed CSV header, ragged rows (fewer/more cells than the header), duplicate header names, a multi-sheet workbook with a blank leading sheet, and a formula cell that errors (`#DIV/0!`). Found 3 real issues, fixed all:

1. **`sellingPrice` had no upper bound** (`z.coerce.number().min(0)`, no max/finite). Empirically confirmed the actual failure mode against the live DB: `Infinity` serializes to `null` over the wire (JSON has no Infinity representation) and throws a not-null violation; a large-but-finite value throws `numeric field overflow`. **Both fail the entire batch insert**, not just the bad row — same failure class as the barcode-collision bug already guarded against, just missed for numeric columns. Fixed: `.finite().max(99999999.99)` matching `selling_price numeric(10,2)`'s actual range. Same reasoning applied to `reorderLevel` (`.max(1000000)`, a sane cap well under Postgres `integer`'s range) and `packSize`/`secondaryPackSize` (`.max(100000)`), and added generous `.max()` string-length caps to every text field (name/company/etc. — Excel allows ~32k chars in one cell; Postgres `text` has no limit, so without a cap this was a data-quality gap, not a crash risk). All in the **shared** `medicineSchema`, so the single-add form gets the same protection, not just bulk import.
2. **Multi-sheet workbooks**: `parseExcel` always read `worksheets[0]`, silently returning "no data" (or worse, garbage) for a real-world export where sheet 1 is a blank cover page and the actual data is on sheet 2. Fixed: pick the first worksheet with `actualRowCount > 0`. (Data genuinely split across *multiple* non-empty sheets still isn't merged — would need a sheet-picker UI, judged out of scope for this pass.)
3. **Empty CSV reported the wrong error code** (`unreadableFile` instead of `emptyFile`) — cosmetic (both are handled, non-crashing), but misleading: told the user to check for corruption when the real issue was just an empty file. Fixed by checking for blank input before handing it to Papa.parse.

Also added, as defense-in-depth rather than fixes for confirmed bugs: a 20MB raw-file-size cap before parsing even starts (client-side parsing has no server-side size limit in front of it — mitigates a zip-bomb-style malicious `.xlsx` hanging the uploader's own browser tab; blast radius is self-contained to that one tab, not cross-tenant or server-side, since the raw file is never uploaded) and a 5,000-character per-cell truncation applied uniformly to both Excel and CSV rows (protects matching/preview rendering from one absurd cell before the schema's own field-length caps would catch it). Confirmed (via existing `dangerouslySetInnerHTML` grep + this pass's SQL/HTML-shaped-name test) that stored medicine names are never a stored-XSS or SQL-injection vector — React's default JSX escaping and Supabase's parameterized `.insert()` handle both by construction; the one `dangerouslySetInnerHTML` in the codebase (sales invoice print CSS) never interpolates user data.

**Flagged, then fixed on confirmation**: a TOCTOU duplicate-name race — two concurrent imports (or an import racing the manual single-add form) for the same medicine name could both pass their pre-insert duplicate check and both succeed, since there was no DB-level unique constraint on `(store_id, name)` (only on `(store_id, barcode)`). Pre-existing, not introduced by bulk import (already possible with two people manually adding the same medicine at once) — bulk import just widens the window (imports take longer, more overlap opportunity). Surfaced this as a decision rather than silently fixing it, since a unique constraint is a real schema commitment; Suraj said yes.

Migration `20260803123000_medicine_name_unique_per_store.sql`: `create unique index medicines_store_name_key on medicines (store_id, lower(trim(regexp_replace(name, '\s+', ' ', 'g')))) where is_active;` — case/whitespace-insensitive (matches the app-level `normalizeText` check) and scoped to active rows (a deactivated medicine's old name doesn't block reuse), but **deliberately not** as aggressive as the app-level heuristic, which also strips punctuation ("Vitamin-D3" == "Vitamin D3" in the JS check but NOT at the DB level) — the constraint only needs to catch a real race (the same string landing twice), not double as the primary fuzzy-duplicate detector; being looser avoids ever hard-blocking two legitimately distinct product names that happen to share alphanumerics. Checked the live DB for existing violations before applying (zero found, so no data cleanup/decision needed).

Ripple effects, all fixed: `createMedicine`/`updateMedicine` previously mapped *any* `23505` (unique-violation) error straight to "duplicate barcode" — now wrong, since a name collision raises the same Postgres code. Added `uniqueViolationField()` (checks which constraint name is in the error message) so the UI says the right thing (new `errorDuplicateName` message). `bulkImportMedicines`'s batch insert now falls back to inserting rows one-by-one if the whole batch fails (which a genuine race would cause, despite the pre-check) — otherwise one unlucky collision would have failed every row in what could be a multi-thousand-row import. Live-tested by simulating a real race (insert a colliding name via a second client *after* the snapshot the pre-check used, but *before* the batch insert runs): confirmed the batch insert fails as expected, the fallback correctly imports the 2 non-colliding rows and reports exactly the 1 colliding row as a duplicate (not a generic failure), and the final DB state has no duplicate and lost no data.

### 2026-08-03 — Smart Excel/CSV medicine import (generic column mapping, not hardcoded to one file format)

User wanted to bulk-add medicines by uploading a spreadsheet exported from a previous system (sample shown: Marg-style pharmacy export — `code, name, unit, stock, deal, free, pur_deal, pur_free, cost, value, mrp, pur_rate, rate, company`). Explicitly asked this be **generic** — any user's own column headers, auto-detected and mapped to RxSync's schema, with a manual-mapping override — "as smart as you can make it without exceptions."

Confirmed scope with the user beforehand: **catalog only, no stock import** (the sample's `stock` column has no accompanying expiry date, and every `medicine_batches` row needs a real one for FEFO/expiry alerts — faking one would silently defeat that safety feature; stock gets added afterward via Purchases/Stock Adjustment, which both require real batch data properly). **Skip duplicates, report them** (case/whitespace-insensitive name match against the existing catalog; existing rows are never overwritten, e.g. a GST% the user already corrected).

Design:
- **Dependency**: rejected `xlsx` (SheetJS) — the npm registry's last-ever published version (0.18.5) carries two HIGH-severity CVEs (prototype pollution, ReDoS) directly in the untrusted-file-parsing code path this feature's entire purpose is. Also rejected SheetJS's own CDN-tarball install (works, but invisible to `npm audit`/Dependabot going forward). Used `exceljs` (.xlsx/.xls) + `papaparse` (.csv) instead — both actively maintained and npm-tracked. `exceljs` pulled in a moderate-severity transitive `uuid@8.3.2` advisory, but traced it to source: `exceljs` only ever calls `uuidv4()`, and the advisory (`GHSA-w5hq-g745-h8pq`) is specific to `v3()/v5()/v6()` called with an explicit `buf` argument — unreachable in this codebase. Left as-is rather than force a major downgrade to `exceljs@3.4.0` for zero actual benefit.
- **Column matching** (`src/lib/import/medicine-import-fields.ts`): plain deterministic heuristic — normalize headers/aliases (lowercase, strip punctuation), score exact > whole-word > substring > word-overlap, greedy best-score-first assignment so no header or field is claimed twice, confidence threshold below which a field is left unmapped rather than guessed. Deliberately **not** AI/LLM-based — predictable and debuggable; a wrong guess is always traceable to a specific alias/score, and the manual mapping UI (every field, not just the auto-detected ones) is the override. `excludeKeywords` (e.g. `sellingPrice` excludes headers containing "pur"/"cost"/"buy") stops purchase-side columns like `pur_rate` from false-matching sale-side fields when no better candidate exists.
- **Robustness**: file parsing (`spreadsheet-parser.ts`) never throws past a typed `ImportParseError` with a translatable code; blank rows skipped, duplicate header names de-duplicated (`Name`, `Name (2)`) instead of silently clobbering a column; numeric cells strip currency symbols/thousands separators (`"₹1,234.50"` → `1234.5`) rather than failing the row; a column-mapped field that's blank on one specific row still falls back to its schema-required default (e.g. price → 0) instead of vanishing and failing validation — found by the harness test, not assumed correct. Reused the exact `medicineSchema` (moved from `medicines.ts` to `validators.ts` so both the single-add form and the importer validate identically — also required, since a `"use server"` file can only export async functions, not a Zod schema value).
- **Barcode collisions**: pre-checked against existing + in-batch barcodes and silently nulled (not rejected) on collision, so one recycled/blank barcode in a legacy export can't sink an otherwise-good row or the whole batch insert on the unique-constraint error.

Verified: a standalone harness (`node --experimental-strip-types`) against the exact sample column set, an unrelated header set (confirms it stays quiet rather than false-matching), an alternate real-world spelling set, and messy rows (garbage price, missing name, blank cells, currency-formatted numbers, object-shaped cell junk) — no crashes anywhere. Live-tested the DB-side insert logic (RLS/tenant isolation, store_id auto-default, duplicate skip, barcode-collision nulling) against a throwaway store with a signed-in owner JWT, since `bulkImportMedicines`'s own `createClient()` depends on `next/headers` and can't be invoked outside a real Next.js request scope.

### 2026-08-03 — Fixed Gross Profit report showing negative on genuinely profitable sales

User flagged Gross Profit reading -₹2,584.78 over a 90-day window with ₹45,038.75 in sales and asked for a deep root-cause check. Found: `reports/page.tsx`'s profit calc subtracted `medicine_batches.purchase_price` (the raw unit cost from the purchase form, GST-**inclusive** by default since `purchases.is_gst_inclusive` defaults true) directly from `lineTaxable` (GST-**exclusive** revenue). Comparing an inclusive cost against an exclusive revenue overstates cost by the line's GST% on every sale — enough to flip already-thin pharmacy retail margins negative even when the store is profitable. This is a distinct bug from the already-documented "not true FEFO historical cost" approximation caveat in the UI.

Fix: divide cost by `1 + gst_percent/100` before subtracting, mirroring the same reverse-GST math already used for revenue. Residual known limitation (documented in brain.md, not fixed): this assumes the batch's last-recorded cost was GST-inclusive; a batch whose most recent restock used the exclusive-GST purchase toggle would have its already-net cost divided again, understating cost slightly. Not tracked per-batch today — fixing that needs an extra `purchase_items`/`purchases` join to find each batch's last contributing purchase's `is_gst_inclusive` flag, judged not worth the added query cost while that toggle is rarely used.

### 2026-07-21 — Post-launch polish: closed the 2 remaining audit findings, added credit-note printing and reorder-by-stockist

Follow-up to the same day's audit-and-fix entry above. Asked "what more logical changes can be done," proposed a prioritized list, user said proceed. Did the small, already-scoped items rather than the open-ended bigger ones (PO workflow, PDF export, prescription image, test suite — all deferred, listed in brain.md, each needs its own scoping before starting):

- **Dialog staleness fix**: `StockAdjustmentDialog`, `PurchaseReturnDialog`, and the pre-existing `BatchesDialog` all cached their fetched batch/item list in local state and never refetched on reopen, so quantities could go visibly stale within a session (never caused bad writes — the RPCs always re-validate server-side — just a confusing display). Fixed by resetting the cached state to `null` on close.
- **Return-race fix** (migration `20260721114131`): `create_sale_return`/`create_purchase_return`'s "how much already returned" check wasn't locked, so two concurrent returns on the same line could both pass the check and jointly over-return. Now `SELECT ... FOR UPDATE` locks the sale_item/purchase_item row before that check, serializing concurrent returns on the same line. Re-verified normal (non-concurrent) return math is unaffected.
- **Printable credit notes**: new `/dashboard/credit-notes/sale/[id]` and `/purchase/[id]` pages, visually in the same family as the sales invoice page (reuses its `PrintButton`), linked from the Reports Credit Notes tab. Kept simple — a single inclusive amount per line, not a full CGST/SGST breakdown, since `sale_return_items`/`purchase_return_items` only ever stored the final `refund_amount`/`credit_amount`; adding a stored tax split would need another migration and wasn't asked for.
- **Reorder-by-stockist**: the Reports Low Stock tab now shows each medicine's most-recently-purchased-from supplier (derived from `purchase_items`/`purchases`, reduced to most-recent-per-medicine in application code rather than relying on PostgREST's embedded-table ordering, which doesn't have a clean supabase-js syntax for this shape) and a "Reorder" link to `/dashboard/purchases/new?medicineId=X&supplierId=Y`. The New Purchase page and form now accept those as optional prefills — supplier pre-selected, first line pre-filled with the medicine (and its catalog GST%).

All changes verified live: reran the sale/purchase return flow after the locking change (math unchanged, confirmed by hand), executed both credit-note pages' exact queries as an authenticated user (RLS path, not admin bypass) to confirm they resolve without error, and executed the reorder-lookup query directly. No new migration needed for the credit-note pages or the reorder feature — pure reads over existing tables/columns.

### 2026-07-21 — Post-launch audit of the stockist feature set found and fixed 4 real bugs

After all 5 stockist phases shipped, did a critical self-review rather than taking the "done" status at face value. Found:

1. **`create_purchase_return` ignored Phase 4's GST-inclusive/exclusive toggle** — always treated `unit_cost` as inclusive, under-crediting the supplier for returns against exclusive-GST purchases. Phase 3 was written before Phase 4 existed and was never revisited.
2. **`create_sale_return` ignored the pre/post-16-July pricing-formula split** — same under-refund pattern, this time for sales before 2026-07-16. This directly contradicted what brain.md/SPECS.md claimed ("returns sidestep this ambiguity") — the claim was wrong; returns never actually branched on era.
3. **Phase 5's Gross Profit and Breakdown reports had the same era-blind assumption**, reachable today via the 90-day filter.
4. **`create_sale_return` never prorated the sale's overall checkout-level `discount_amount`** into the refund — a return against a sale with a flat discount over-refunded relative to what the customer actually paid.

Fixed in `20260721111347_fix_returns_gst_formula_and_discount.sql` (both return RPCs) plus a `reports/page.tsx` code change (no schema change needed there). The discount proration reconstructs the ratio from already-stored columns (`discount_ratio = discount_amount / (total + discount_amount)`), which holds for both the old and new `create_sale` formulas since `discount_amount` was always a single flat subtraction reaching the final `total` in either era.

Verified all three fixes with a live test against a throwaway store, computing expected values by hand first: exclusive-GST purchase return (expected/actual: ₹590/₹590, vs. ₹500 pre-fix), old-era sale return (₹590/₹590, vs. ₹500 pre-fix), and discounted-sale return (₹450/₹450, vs. ₹500 pre-fix) — every case differed from the pre-fix number in the mathematically correct direction.

**Process lesson, added to brain.md**: when a later phase introduces a new pricing-mode flag or era boundary, audit every *earlier* phase's code that recomputes money from the same source columns — fixing `create_sale`'s own discount handling earlier this session didn't prompt a check of whether `create_sale_return` (written after that fix) needed the same treatment, and it did.

### 2026-07-21 — Stockist Phase 5 shipped: all 5 stockist phases complete

Final phase of the stockist feature set: 7 new report tabs, no schema changes (pure reads over what Phases 1-4 already built). Consolidated the friend's ~10 requested report types into fewer, more usable tabs rather than building one tab per literal request line: **Breakdown** covers Product-wise, Company-wise, Area-wise (sales) and Stockist-wise (purchases) as one tab with a view selector, since they're all "group revenue/spend by X" over basically the same data shape. **Gross Profit** (daily/monthly/yearly) approximates cost using each batch's current `purchase_price` — flagged in the UI as an approximation, since true FEFO-at-time-of-sale cost isn't tracked per sale_item historically. **Outstanding**, **Ledger**, and **Payments** each cover both party (customer) and stockist (supplier) sides via a toggle, reusing the exact ledger tables Phase 1 built. **Credit Notes** and **Stock Issue** read directly from Phase 3's and Phase 2's tables respectively.

Verified the one genuinely new/risky query — a `sale_items` select with a *filtered* nested join (`sales!inner(sale_date, status, customers(area))` + `.eq("sales.status", ...)`) — actually executes correctly against live data before trusting the report numbers; PostgREST's embedded-resource filter syntax isn't something used elsewhere in this codebase yet.

**Also fixed while verifying**: found two orphaned test stores left over from this session's earlier live-test scripts (Phase 2/3 and Phase 4 tests) — their cleanup step (`stores.delete()`) had been failing *silently* (unchecked `.error`) on a `purchase_items_medicine_id_fkey` violation, because Postgres doesn't guarantee `purchases`/`sales` cascade-delete before `medicines` when both cascade from the same `stores` delete in one statement. Cleaned up by deleting dependent tables explicitly in the right order first. Documented in brain.md so future live-test scripts check cleanup errors and delete sales/purchases before the store.

### 2026-07-21 — Stockist Phase 4 shipped (nested pack size, GST inclusive/exclusive toggle, customer area)

Three independent additions, batched into one migration since none depends on the others: `medicines.secondary_pack_size`/`secondary_unit_label` (nullable, purely descriptive — lets the catalog show "box of 10 strips × 10 tablets" without changing how stock is tracked, which stays in base units exactly as before); `customers.area` (feeds the Route/Area-wise report in Phase 5); and `purchases.is_gst_inclusive` (default `true`), which `create_purchase`/`update_purchase` now branch on — inclusive keeps the existing reverse-calc, exclusive treats `unit_cost` as the taxable base and adds GST on top. Live-tested the new exclusive branch specifically (the only genuinely new math path): qty 10 × ₹100, 18% GST correctly produced taxable ₹1,000 + CGST/SGST ₹90 each = total ₹1,180. Moving straight into Phase 5 (reports).

### 2026-07-21 — Stockist Phase 3 UI shipped (credit notes complete)

Finished the Phase 3 UI left over from 2026-07-20: `src/lib/actions/sale-returns.ts` and `purchase-returns.ts` (thin wrappers around `create_sale_return`/`create_purchase_return`), a Return Items dialog next to the Print button on the Sale Invoice page, and a Purchase Return dialog reachable from Purchase row actions. `tsc`/`eslint` clean. The RPC backend was already live-tested and verified correct on 2026-07-20; this pass only added the client-facing forms on top of it, no schema/RPC changes. Credit notes (sale & purchase returns) are now fully usable end to end. Continuing straight into Phases 4–5.

### 2026-07-20 — Stockist Phases 2 & 3 (DB side): stock adjustments shipped, credit notes DB-only — paused for the day, resume with Phase 3 UI

Continuing the stockist feature set (see entry below for Phase 1 and full context).

**Phase 2 (stock adjustments) — fully shipped.** `stock_adjustments` table + `public.adjust_stock` RPC: signed `quantity_delta` (add/remove), a `stock_adjustment_reason` enum (opening_stock/damaged/expired/lost/found/correction/other), the same batch-row-locking oversell guard `create_sale` uses, and — when no existing batch is specified — the same upsert-by-`batch_no` batch-creation logic `create_purchase` uses (for opening-stock-style first entries). UI: an "Adjust stock" action on each Inventory row (`stock-adjustment-dialog.tsx`), with an Add/Remove toggle that filters which reasons are offered (you can't select "damaged" while adding stock). Live-tested: add, remove, and the oversell guard all behaved exactly as expected.

**Phase 3 (credit notes) — database side only, UI not built yet.** `sale_returns`/`sale_return_items` + `public.create_sale_return`, and `purchase_returns`/`purchase_return_items` + `public.create_purchase_return` (migration `20260720195635_credit_notes.sql`, live). Key design calls:
- The original sale/purchase is **never modified** — a return is its own document referencing it, which is how GST credit notes actually work in practice, and conveniently sidesteps needing to know whether a given historical sale used the pre- or post-16-July pricing formula (see that entry below) — the return just reads whatever `unit_price`/`gst_percent`/`discount_percent` was snapshotted on the original line and computes its own value from it.
- Reused the existing `'adjustment'` ledger type on both `customer_credit_transactions` and `supplier_payable_transactions` rather than adding a new enum value for `sale_return`/`purchase_return` — `ALTER TYPE ... ADD VALUE` has transactional-visibility rules that are easy to trip over inside a single migration, and the dedicated return tables are already the real audit trail; the ledger only needs the resulting balance delta.
- Refund/credit per line is proportional: `(returned qty ÷ total dispensed qty including free units) × the line's paid value`. Free units carry zero monetary weight by construction (never multiplied into price), so this can't over- or under-credit.
- A quantity-already-returned check (summed from existing return-item rows) prevents returning more than was ever dispensed, across multiple partial returns.

Live-tested end to end: a sale with 10 paid + 2 free units, returning 6 of the 12 dispensed correctly refunded exactly half the paid line value and put the customer into credit by that exact amount; the over-return guard correctly blocked returning more than the 6 remaining. Same result pattern for a purchase return against a stockist (partial return credited exactly proportionally, oversell-style guard blocked an excessive return, and — importantly — returning goods from an *already fully-paid* purchase correctly drove the supplier's payable balance negative, meaning the stockist now owes the store money, which is the correct real-world outcome). No bugs found.

**What's left for Phase 3** (this is the resume point): `src/lib/actions/sale-returns.ts` and `purchase-returns.ts` server actions (thin wrappers around the two RPCs, same pattern as every other action file), and UI — a "Return items" dialog on the Sale Invoice page (`sales/[id]/invoice/page.tsx`) listing that sale's lines with a quantity-to-return input capped at what's still returnable, and the equivalent on the Purchase detail/edit page. The RPCs take snake_case JSON item keys (`sale_item_id`/`purchase_item_id`, `quantity`) — matching `create_sale`'s convention, not `create_purchase`'s camelCase one, since these are more directly parallel to `create_sale`. eslint hasn't been run yet on the Phase 2/3 files (`tsc` passed clean). Phases 4 (nested pack size + GST toggle + customer area) and 5 (reports) haven't been started.

### 2026-07-20 — Stockist/distributor feature set kicked off; Phase 1 (accounts payable to suppliers) shipped

A domain-expert review (a friend who is both a Medical Representative and a medical shop owner) left handwritten feedback requesting features RxSync didn't have: accounts payable to suppliers ("stockist" outstanding/ledger/payment), sale & purchase return credit notes, ad-hoc stock write-offs, multi-level pack sizes, a GST inclusive/exclusive toggle on purchases, and roughly a dozen report types. Scoped into a 5-phase plan (full plan at `C:\Users\Suraj S\.claude\plans\ethereal-sniffing-scroll.md`), sequenced by dependency: (1) stockist ledger foundation → (2) stock adjustments → (3) credit notes (need the ledgers from 1) → (4) nested pack size + GST toggle + customer area → (5) reports (read the data the earlier phases produce). Confirmed scope decisions: Route/Area reports will be built (add an Area field to Customers), nested pack sizes are catalog-description-only this pass (no unit-conversion UI yet), and the GST inclusive/exclusive toggle is one switch per whole purchase, not per line.

**Phase 1 (accounts payable) shipped**, mirroring the existing customer Udhaar (receivables) system exactly rather than inventing a new pattern: `suppliers.payable_balance` (derived, guarded the same way as `customers.credit_balance` — a `pg_trigger_depth() <= 1` guard blocks direct updates) + `supplier_payable_transactions` ledger (`purchase_payable`/`payment`/`adjustment`, same RLS shape as `customer_credit_transactions` — client-direct inserts restricted to `type='payment'`). `purchases` gained `amount_paid` (mirrors `sales.amount_paid`, backfilled as fully-paid for existing rows), and `create_purchase`/`update_purchase`/`delete_purchase` now post/reverse the payable ledger entry for a purchase. New Supplier detail page (`suppliers/[id]/page.tsx`) mirrors the Customer detail page; Purchase form gained an Amount Paid field.

A live multi-edit test (create a partially-paid purchase → edit it twice → record a separate payment → delete it, run against a throwaway seeded test store, not just a single create-once check) caught a real bug before it could reach real data: `update_purchase`/`delete_purchase` computed "how much to reverse" by summing only `type='purchase_payable'` rows for that purchase, which ignores earlier `'adjustment'` reversal rows posted by prior edits — so a second edit or an edit-then-delete reversed a stale amount instead of the true current net, corrupting the supplier's balance. Fixed by summing *all* ledger rows tied to that purchase id regardless of type (`20260720194457_fix_supplier_payable_reversal.sql`). Re-ran the same test after the fix; all values matched by hand-traced expectation. This class of bug only surfaces after 2+ edits, which a single-pass smoke test wouldn't have caught — worth remembering for the remaining stockist phases, all of which touch similar ledger-reversal logic (credit notes especially).

### 2026-07-20 — GST% locked to a dropdown; dummy medicine records + their transactions cleaned from production

Live-data audit (prompted by the GST fixes above) found the catalog's free-number GST% field had let real typos into production: medicine #74 "Medicine One" (obvious placeholder data — generic name "Lenore Ellis", category "Fugiat consectetur", Lorem-Ipsum-style) at 12% (the pre-Sept-2025 slab, now abolished) and #73 "Ashwagandha" at 10% (not a real GST slab at all). User confirmed both were leftover test data and asked for them to be deleted along with their linked transactions.

**Prevention:** `gstPercent` in the Add Medicine dialog and the Purchase form's per-line field are no longer free-number inputs — both are now a `<Select>` constrained to the three valid medical-product slabs (0% nil-rated, 5% standard, 18% supplements/equipment), so a stray keystroke can no longer produce an invalid rate again.

**Cleanup:** Both medicines turned out to have real linked history (5 sales + 1 purchase for #74 on the user's own "SONNAR" store; 4 sales + 1 purchase for #73 on "Avadhut Ayureveda", one of which — sale #23 — was a real mixed-item sale with a second, non-dummy product "Triphala Churna"). Handled carefully rather than a blind cascade delete:
- Deleted only the dummy line from sale #23, kept the sale and its real Triphala Churna line, and recomputed the sale's subtotal/CGST/SGST/total from just that remaining line (dropping the original discount_amount, since there's no principled way to attribute a flat rupee discount to one of two removed/kept lines).
- Two of the deleted sales had real customer-credit-ledger entries (a `sale_credit` and a partial one). Deleting a `sales` row does **not** clean up or reverse `customer_credit_transactions` — the FK is `ON DELETE SET NULL`, not `CASCADE`, and `customers.credit_balance` is guarded against direct updates (`pg_trigger_depth() <= 1` check) — so the only correct fix is deleting the stale ledger rows and inserting a `type = 'adjustment'` entry for the reversal amount, letting the existing `AFTER INSERT` trigger apply it. Verified the customer's final balance against the arithmetic by hand.
- The rest (8 "pure" dummy sales/2 purchases with no other real items) were deleted outright — their `sale_items`/`purchase_items`/`medicine_batches` all cascade automatically; only the medicines themselves had to be deleted last (both sale_items and purchase_items have `ON DELETE RESTRICT` on `medicine_id`, so nothing could reference them at deletion time).

**Gotcha worth remembering:** sale #23 predates the 2026-07-16 migration that switched `create_sale` from exclusive-GST pricing (tax added on top of `unit_price`) to inclusive-GST pricing (tax backed out of it) — see the 2026-07-20 entry below. Nothing in `sales`/`sale_items` records which formula was in effect for a given historical row; it has to be inferred from `sale_date` vs. that migration's timestamp. Any future work recomputing or auditing old sale data needs to account for this.

### 2026-07-20 — GST% editable per purchase line; two real bugs found and fixed in `create_sale`

Follow-up to the same day's purchase-GST work below: user asked for GST% to be visible and editable per purchase line (it was previously invisible, silently pulled server-side from the medicine's catalog record), since a specific supplier invoice can legitimately state a different rate than the catalog default. `new-purchase-form.tsx` now pre-fills GST% from the selected medicine (also on the inline "add new medicine" flow) but lets it be overridden; `create_purchase`/`update_purchase` now take `gst_percent` from the item payload instead of looking it up, keeping only a lightweight medicine-belongs-to-store existence check (migration `20260720175716_purchase_gst_percent_client_supplied.sql`).

User then asked for a full-project audit of GST correctness, which surfaced two real bugs in `create_sale` (not purchases — purchases have no invoice-level discount, only per-line, so this class of bug doesn't apply there):

1. **Dropped validation guards.** The 2026-07-13 `billing_validation_guards` migration deliberately added three checks to `create_sale`: discount can't be negative, amount paid can't be negative, discount can't exceed the sale's own subtotal+tax (with a comment explaining exactly why — an oversized discount drives `total` negative, which then makes `v_credit_amount = total - amount_paid` negative too, silently skipping the credit-ledger entry for an unpaid sale). The 2026-07-16 `update_rpc_for_invoice_lines` migration fully rewrote `create_sale` for the reverse-GST feature via `CREATE OR REPLACE FUNCTION` and, being a complete body replacement, silently dropped all three guards. They were missing from production until fixed today.
2. **CGST/SGST not reduced by discount.** That same 2026-07-16 rewrite left `cgst_amount`/`sgst_amount` untouched when `p_discount_amount` is applied — only `total` was reduced, and `subtotal` was force-derived as `total - cgst - sgst` to keep the numbers self-consistent. Net effect: any sale using Billing's "Discount (₹)" field saved/printed an inflated CGST+SGST and deflated Taxable Value relative to the actual discounted sale — a real GST-compliance defect on the tax invoice, not cosmetic.

Fixed in migration `20260720180728_fix_create_sale_discount_guards.sql`: restored the three guards, and now prorate CGST/SGST by the discount's share of the pre-discount total before deriving `subtotal`, so `subtotal + cgst + sgst == total` holds exactly and the tax shown matches the discounted value. Verified by hand: qty 1 @ ₹112 inclusive, 12% GST, 10% (₹11.20) discount → correctly gives taxable ₹90 + GST ₹10.80, total ₹100.80 (old code would've kept GST pinned at ₹12 and let taxable value silently absorb the whole discount).

**Standing lesson, added to `brain.md`:** a full `CREATE OR REPLACE FUNCTION` on a financial RPC (`create_sale`, `create_purchase`, `update_purchase`) can silently drop guards a previous migration added, since the entire body is replaced wholesale. Diff against the previous full function body before writing a replacement, don't just bolt the new feature onto a half-remembered version.

Both migrations pushed and verified live 2026-07-20 (Suraj approved each push; auto-mode correctly blocked the unattended `db push` both times).

### 2026-07-20 — Reverse GST calculation extended to purchases; `brain.md` added

Purchases previously recorded no GST at all — `purchase_items` had no `gst_percent`, and `purchases` had no `subtotal`/`cgst_amount`/`sgst_amount`, only a flat `total`. Sales already treated `unit_price` as GST-inclusive and reverse-calculated CGST/SGST per line (migration `20260716000001`); purchases had a comment claiming "exclusive of GST, normal logic" but no actual GST logic ran. User confirmed suppliers' prices should be treated the same way as sales (GST-inclusive), so `purchase_items.gst_percent` and `purchases.subtotal`/`cgst_amount`/`sgst_amount` were added (migration `20260720165819_purchase_gst_reverse_calc.sql`), and `create_purchase`/`update_purchase` now do the identical reverse calc per line (taxable value = inclusive / (1 + gst%), gst = inclusive − taxable), summed server-side — mirroring `create_sale`. Existing purchase rows were backfilled best-effort using each medicine's *current* `gst_percent` (historical per-purchase rate wasn't captured before this).

While doing this, the RPCs' `p_total` parameter (client-computed, and silently ignored `discount_percent`) was dropped — total is now computed server-side from the items, same "never trust a client-supplied total" rule sales already followed. `src/lib/actions/purchases.ts` updated accordingly; `new-purchase-form.tsx`'s totals footer now shows Subtotal/GST/Total (needs each medicine's `gst_percent`, so the purchase pages' medicine queries and the inline "add new medicine" flow — `MedicineFormDialog`'s `onCreated` callback — were widened to carry it through).

Migration pushed and verified live 2026-07-20 (Suraj approved after auto-mode correctly blocked the unattended prod schema push). Also discovered while pushing: two earlier migrations (`20260716000000`, `20260716000001`) were live in the schema but missing from the CLI's remote migration-history table (applied outside `db push` previously) — repaired via `supabase migration repair --status applied`. Worth remembering this can happen again; verify actual live schema before assuming migration-history state is accurate.

Also added **`brain.md`** (root) — a condensed, current-state-only project snapshot (stack, standing conventions, full tracked-file tree) meant to be read at the start of every session instead of re-exploring the repo or re-reading this file's full history, to cut token spend. Enforced via a new root `CLAUDE.md` (auto-loaded every session) that tells the agent to read `brain.md` first. This SPECS.md decision log is unchanged in purpose — `brain.md` is current-state-only and points here when rationale is needed.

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
