# Task for Gemini — finish Scan Bill v2, then counter & owner helpers

You are continuing work on **RxSync**, a multi-store pharmacy SaaS used by Indian medical
store owners (mostly on phones, many in Marathi/Hindi). Another AI (Claude) started this
work and paused it. Read this whole file before touching code.

---

## 0. Ground rules (non-negotiable)

1. **Read `brain.md` in full first.** It is the current map of the stack, conventions and
   file structure. Read `AGENTS.md` before using any Next.js API (Next.js 16 — APIs differ
   from what you remember; middleware is `src/proxy.ts`).
2. **No database changes on production.** You may *write* migration files in
   `supabase/migrations/` (name `YYYYMMDDHHMMSS_name.sql`, additive only, RLS on every new
   table, `store_id default private.current_store_id()`), but **never apply them** and never
   run SQL against the live project. Mark them "not applied" in `brain.md`.
3. **Never `git push`** and never deploy. Commit locally in small commits only when a
   phase is fully green (section 7). The owner pushes.
4. **Never bypass the billing gate** (subscription/lapse triggers in the DB). Never touch
   `.env*` files or print secrets.
5. **Commit only your own hunks.** Other tools edit this repo. Check `git diff` before
   committing; don't reformat unrelated files.
6. **i18n:** every visible string goes into `messages/en.json`, `messages/hi.json`,
   `messages/mr.json` (same key paths in all three). These files have **mixed line
   endings** — insert keys with a small node script or targeted edits; do not re-serialize
   the whole file with `JSON.stringify` (it destroys the diff).
7. **Plain words in UI.** The user is a shop owner, not an accountant or a developer.
   Say "Rate", "Free", "Batch", "Expiry", "Total on bill" — never "unit_cost",
   "variance", "entity", "OCR", "AI". Hindi/Marathi must be natural shop language
   (e.g. mr: "बिल", "दर", "फ्री", "बॅच", "एक्सपायरी").
8. **Phone first.** Every screen must work at 360px wide with one thumb:
   - tap targets ≥ 40px (`h-10` buttons, `h-9` minimum for compact inputs);
   - inputs use `text-base md:text-sm` (iOS zooms on <16px text);
   - no horizontal scrolling of the page; wide tables become cards below `sm`;
   - sticky primary action at the bottom on long phone screens;
   - phones block `input.click()` without a user tap — never auto-open a file picker.
9. **Think like the store owner.** Before finishing any screen ask: "What does the owner
   need to check here, and can he see it without scrolling or calculating?" Show totals,
   show what differs, show what will happen *before* he taps.
10. **Roles:** purchase cost / margin is visible only where
    `canViewPurchaseCost(role)` (`src/lib/auth/get-profile.ts:124`) is true
    (owner, pharmacist, accountant, platform_admin). `v_medicine_batches.purchase_price` is
    masked for other roles. Never leak cost to a staff/cashier screen.
11. **Postgres/Supabase gotchas already learned:**
    - escape `%` and `_` in any `ilike` value (see `escapeLike` in
      `src/lib/actions/purchases.ts`);
    - purchase `unit_cost`, `mrp`, `purchase_price` are `numeric(10,2)` — round to 2 dp;
    - medicine names are unique per store on `lower(trim(collapsed spaces))` where active.
12. **UI kit:** Base UI + Tailwind v4 + existing components in `src/components/ui`. Reuse
    existing patterns (look at a sibling page first). Do not add new UI libraries.

---

## 1. Current state (what is already done — do NOT redo)

Live on `main` (commits `0910b41`, `ee64dcb`): **Scan Bill v1**.
`/dashboard/purchases/new?scan=1` → upload photo/PDF → server reads it via Gemini/OpenRouter
(`src/app/api/purchases/scan-bill/...`, `src/lib/purchase-bill-scan.ts`) → supplier match,
medicine match, duplicate-invoice warning → "Apply" fills the purchase form.

**Uncommitted in the working tree (Claude's paused work — Scan Bill v2):**

| File | What it contains |
|---|---|
| `src/lib/purchase-bill-scan.ts` | `computeScanTotals()` (lines added up vs printed bill total, GST inclusive/exclusive aware, ±₹1 tolerance) and `convertPackLineToUnits()` (strip→tablet: qty×size, rate÷size, MRP÷size, 2 dp) |
| `scripts/test-purchase-bill-scan.cjs` | 27 checks incl. the real "Sadhana" bill (2234.08 + 193.00 = 2427.08 vs printed 2427 → matches) |
| `src/app/dashboard/purchases/scanned-items-preview.tsx` (new) | Item list before Apply: cards on phone, table on `sm+`, totals box, per-line "Billed in strips?" toggle |
| `src/app/dashboard/purchases/scan-bill-panel.tsx` | Page staging: thumbnails, Rotate (canvas), Remove, "Add page N", "Read bill (N pages)"; "Pages" button to go back after reading; pack conversion applied in `applyToForm` |
| `messages/{en,hi,mr}.json` | `Purchases.scan.preview.*` and `Purchases.scan.{pdfAlone,maxPages,editPages,stagedHint,pageLabel,removePage,rotate,readBill,appliedToast}` |
| `brain.md` | Note for the preview/totals; **staging/rotate/pack not yet documented** |

`tsc` and `eslint` passed on this state. **`next build` has not been run since the last
panel rework, and nothing has been tested in a browser.**

**Already exists in the app (don't rebuild — link to it or extend it):**

- Billing keyboard: F2 / `/` search, F4 substitute finder, F8 or Ctrl+Enter checkout,
  Ctrl+B — `src/app/dashboard/billing/billing-client.tsx` ~lines 545–580;
  shortcuts dialog `billing-shortcuts-dialog.tsx`.
- Repeat a past bill: `/dashboard/billing?repeat=<saleId>`.
- Refill reminders with WhatsApp: `/dashboard/refills` (`refills-client.tsx`,
  `buildWhatsAppShareUrl` from `src/lib/whatsapp.ts`).
- **Galla / cash count already exists:** `/dashboard/accounts/cash-book` — table
  `cash_book_days` (opening_float, expected_cash, counted_cash, variance, denominations
  jsonb, notes, lockable). Helpers in `src/lib/dashboard-counter.ts`.
- Dead stock insight: `/dashboard/insights/dead-stock`; expiry markdown insight.
- Orders: shortbook / reorder with last purchase rate (`src/lib/reorder.ts`, `lastRate`).
- Supplier detail page `/dashboard/suppliers/[id]`, payables `/dashboard/accounts/payables`,
  Return to Supplier `/dashboard/suppliers/return`, Collect Udhaar, WhatsApp statement PDF.
- New-store onboarding checklist on `/dashboard` (`src/app/dashboard/page.tsx` ~line 320,
  `isNewStore`, `dismissOnboarding`).

---

## 2. Phase 1 — finish and verify Scan Bill v2 (do this first)

### 2.1 Verify
Run the checks in section 7. Fix anything red. Then test in a browser at **360×740** and at
**1280×800** (Playwright or devtools). Use a real-looking bill image.

### 2.2 Scenarios that must work (test every one)

**Capture / pages**
1. Phone, tap "Take photo / upload bill" → camera → one photo → thumbnail appears with
   "Page 1", Rotate, Remove. Nothing is sent until "Read bill" is tapped.
2. Bill photographed sideways → tap Rotate until upright → Read bill → items read
   correctly. Rotation must be applied to the file actually sent (check the request).
3. Two-page bill → "Add page 2" → second photo → "Read bill (2 pages)".
4. 5th page attempt → toast "max 4 pages", nothing breaks.
5. PDF picked with images already staged → PDF replaces them / is read alone (toast
   `pdfAlone`). PDF thumbnail shows a PDF icon, not a broken image.
6. Remove all pages → back to the Upload button state.
7. Total size > 4 MB → friendly "photo too large" message *before* upload; server 413 →
   same message. Non-JSON server error → generic retry message, no crash.
8. After reading, tap "Pages" → staged pages come back (same rotation) → re-read works.
9. Object URLs are revoked on remove/reset/unmount (no memory leak on low-end Android).
10. Double-tap on "Read bill" sends only one request (button disabled while reading).

**Preview (before Apply)**
11. Every line shows: name, "In your stock list as: X" or "New medicine", batch, expiry
    (MM/YY), qty + free, MRP, rate, disc, GST %, amount.
12. Missing batch/expiry shows amber "not on bill"; OTC defaults (if set) show in grey
    italic so the owner knows they were filled by us.
13. Totals box: goods value, GST (added / already in rates), our total, total printed on
    bill → green "Matches the bill" (show round-off if any) or amber "₹X different — check
    for a missed or wrongly read line".
14. Bill total not read → hide the comparison, show our total only (no fake "matches").
15. A line whose qty × rate − disc ≠ amount (beyond ₹1) shows a small warning on that line.
16. 25+ line bill on phone: list scrolls inside the page smoothly, Apply stays reachable.
17. Long medicine names wrap; no text overflows a card at 360px.

**Strip → tablet**
18. Line "5 strip × ₹45, MRP ₹60", medicine pack size 10 → button says
    "Billed in strips? Tap: 5 strip → 50 tablet". Tap → "Will add 50 tablet @ ₹4.50 each
    (tap to undo)", MRP shown ₹6.00. Tap again → original.
19. Free qty converts too (2 free strips → 20 tablets).
20. Button only appears when the matched medicine has a pack size > 1. Rounding stays at
    2 dp; totals box must not change when converting (same rupees, different units).
21. After Apply, the purchase form shows converted qty/rate; the "check pack" reminder is
    not shown for converted lines.

**Apply / save**
22. Apply → form filled, staged pages cleared, toast "Bill filled — check and save".
23. Apply then scan a *different* bill → previous supplier is not carried over.
24. Duplicate invoice number for the same supplier → warning stays visible; changing
    supplier re-checks (stale responses ignored).
25. Save failure midway (e.g. medicine create fails) → retry does not create duplicate
    supplier/medicines.
26. Hindi and Marathi screens: every new string translated, nothing in English except
    medicine names.
27. Staff role without cost access: preview still works (rates on a purchase bill are
    fine to show to whoever is allowed to create purchases — check
    `requireInventoryEditor`), but no margin/profit text.

### 2.3 Finish
- Update `brain.md` (Scan Bill section): staging/rotate, pack conversion, preview, totals.
- One line in `SPECS.md` Decision Log only if you change a decision.
- Commit: `Scan Bill: item list with bill-total check, rotate/add pages before reading,
  1-tap strip→tablet`. Do not push.

---

## 3. Phase 2 — counter (billing) improvements (code only, no migrations)

All in `src/app/dashboard/billing/` unless noted. Keep the billing screen fast: no extra
query per keystroke; batch queries; debounce.

### 3.1 Below-cost warning
- **Who sees it:** only roles where `canViewPurchaseCost(role)` is true. Pass a boolean
  from `page.tsx` (server) into the client. Other roles: no warning, no cost data sent to
  the browser at all.
- **Data:** batch purchase price from `v_medicine_batches.purchase_price` (masked view —
  only fetch when allowed). Load it together with the batches already loaded, not per row.
- **Rule:** per-unit selling rate (after line discount) < per-unit purchase price →
  show on that cart row a small red chip "Below cost ₹X" and in the checkout summary
  "N items below cost — loss ₹Y". **Warning only, do not block** (owner may clear stock
  intentionally). Compare per sale unit (if selling loose tablets from a strip batch,
  divide cost by pack size — check how `secondary_pack_size` / unit is handled in
  `cart-item-row.tsx` and `billing-helpers.ts`).
- Cost missing (null/0) → no warning (don't guess).
- Scenarios: discount pushes rate below cost; rate edited manually below cost; MRP
  capped (`capAtMrp`, line 96) below cost (old stock, MRP reduced) → warning shows;
  held bill restored → warning recomputed.
- Blocking staff below cost would need a DB change in `create_sale` — **out of scope**,
  write it in section 5 notes only.

### 3.2 "Last rate to this customer"
- When a customer is selected and a medicine is in the cart, show under the row in muted
  text: "Last time: ₹X on 12 Nov" (that customer's most recent `sale_items` row for the
  same medicine, non-cancelled sale).
- One query when the customer changes for all cart medicines, plus one when a new
  medicine is added (cache per customer+medicine in a Map). No query when no customer.
- If last rate ≠ current rate, add a small "Use ₹X" link that sets the unit price
  (through the existing `updateItem(batchId, "unitPrice", …)` so MRP capping still
  applies).
- Scenarios: walk-in (no customer) → nothing shown; customer never bought it → nothing;
  returned/cancelled sale ignored; customer changed mid-bill → hints refresh, stale
  responses ignored (sequence ref, like `dupCheckSeqRef` in scan-bill-panel).

### 3.3 Keyboard flow
- Add **F9** as an alias for checkout (same handler as F8) and list it in
  `billing-shortcuts-dialog.tsx` and the on-screen kbd hints. Don't change existing keys.
- Check: Enter in the search list adds the item and returns focus to search; F-keys do
  nothing while a dialog is open; browser defaults for F-keys are `preventDefault`-ed.

### 3.4 Chronic refill reminders
Already exists at `/dashboard/refills`. Only do this: after a sale that contains a
medicine marked/used as chronic (see how refills page decides), show in the success
screen "Remind on WhatsApp on <date>" if not already covered. If the refills page already
covers it, **skip and note it** — don't duplicate.

---

## 4. Phase 3 — owner helper screens (code only)

### 4.1 Supplier walk-in screen ("Salesman aaya hai")
Route: `/dashboard/suppliers/[id]/visit` (link button on the supplier detail page and in
the supplier row actions: "Salesman visit"). One phone screen the owner opens when the
MR/salesman is at the counter. Sections, in this order, each with count + total:

1. **Payable to this supplier** — outstanding amount, oldest unpaid bill date, overdue if
   `suppliers.credit_days` set. Button "Record payment" (existing dialog).
2. **Return / expiring stock from this supplier** — batches bought from this supplier
   expiring in ≤ 90 days or already expired, with qty and value at cost (cost only if
   allowed). Button "Return to supplier" → `/dashboard/suppliers/return?supplier=<id>`
   prefilled.
3. **Not selling** — medicines last bought from this supplier with stock but no sale in
   60+ days (reuse dead-stock logic from `insights/dead-stock`, filtered by supplier).
4. **Order from him** — shortbook / reorder items whose last supplier is this one
   (reuse `src/lib/reorder.ts`), with last rate. Button "Share order on WhatsApp".

Rules: everything read-only except the existing buttons; all queries scoped by store via
RLS; empty sections show one friendly line, not an empty table; cards on phone.

### 4.2 Galla Tally (closing cash)
**Already built** as Cash Book (`/dashboard/accounts/cash-book`). Do not create a new
table. Only:
- Add a "Count galla" entry point on the dashboard action hub
  (`src/components/dashboard/dashboard-action-hub.tsx`) and in the closing area of the
  dashboard after a set hour (e.g. after 8 pm local) if today's day is not saved/locked.
- Make sure the cash-book page on a phone shows: expected cash (and how it was
  computed: opening + cash sales + udhaar collected in cash − cash expenses − cash
  supplier payments), note counts per denomination with big +/- inputs, difference in
  red/green, note required when difference ≠ 0, Save. Fix gaps you find; don't rewrite.

### 4.3 Store Readiness checklist
A card on `/dashboard` (owner only) "Is your store ready?" with ticks computed from real
data, each item linking to where it's fixed:
- store GSTIN / drug licence / address filled (settings);
- invoice printer/paper size chosen;
- at least N medicines with stock; medicines with no selling price; batches with no
  expiry;
- suppliers added; opening balances entered;
- staff accounts created with correct roles;
- backup/WhatsApp number set.
Hide when all done or dismissed (cookie, like `dismissOnboarding`). Extend the existing
onboarding block if that's cleaner — don't show two checklists at once.
Counts must come from cheap `count: "exact", head: true` queries, run in parallel.

---

## 5. Needs database changes — write the migration, DO NOT apply, ask the owner

1. **Attach original bill photo to the purchase:** private Supabase Storage bucket
   `purchase-bills`, path `<store_id>/<purchase_id>/<n>.jpg`, storage RLS by store,
   column `purchases.bill_files text[]`. Upload after save (compressed ≤ 1600px JPEG),
   show "View bill photo" on the purchase detail page via signed URL.
2. **Block staff from selling below cost** inside `create_sale` (owner can override).
3. Anything Galla-related that the existing `cash_book_days` can't store.

For each: migration file + code behind a check that the column/bucket exists (so code
works before the migration is applied), and a note in `brain.md` "migration X not
applied". Stop and report; the owner decides.

---

## 6. UI/UX standards to follow

- Order on every screen: **what it is → what he must check → the one main action**.
- One primary button per screen (filled); others outline/ghost. Destructive actions need
  confirm.
- Numbers right-aligned, `tabular-nums`, ₹ with Indian grouping (`formatCurrency`).
- Colors: green = OK/matches, amber = check this, red = loss/error. Never color alone —
  always a word or icon too.
- Dates `DD Mon` / expiry `MM/YY`.
- Loading: skeleton or disabled button with spinner; never a blank screen.
- Errors: say what to do ("Photo too large — take it again a bit farther away"), not
  codes.
- Toasts for confirmations; inline messages for things he must fix.
- Respect dark mode (use theme tokens, not raw hex).
- Accessibility: buttons have labels (`aria-label` for icon-only), focus visible,
  keyboard reachable.

---

## 7. Checks — must all pass before every commit

```bash
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit -p .
npx eslint --quiet src scripts
npm run test:pure
node scripts/test-purchase-bill-scan.cjs
npx next build
```

Add pure tests (`scripts/test-*.cjs` style, or the `test:pure` suite) for every new
calculation: below-cost per-unit math, last-rate selection, readiness counts mapping,
walk-in grouping. Fix the cause of failures; don't delete or weaken tests.

---

## 8. Report back when done

Write a short report (in English) listing: what was done per phase, commits made (hash +
title), scenarios from 2.2 you tested and how, anything skipped and why, and the
migration files waiting for the owner. Also give a 3–4 line **Marathi WhatsApp message**
for the store owner explaining the new features in simple words.
