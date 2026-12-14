# RxSync — Project Specs & Decision Log

This file is the living record of what RxSync is, the decisions behind it, and what's been built so far. Update it whenever a meaningful decision or milestone happens — this is not a one-time doc.

## 1. What RxSync Is

A multi-tenant SaaS pharmacy management platform for the Indian market. One admin (the platform owner) onboards independent medical store owners as tenants; each store gets its own isolated data (inventory, billing, customers, suppliers) inside a shared database, gated by Row-Level Security.

Full original functional/nonfunctional requirements and AI-assisted build plan: see [AppPrompt](AppPrompt) (source design doc this project is built from).

## 2. Decision Log

Newest first. Each entry: date, decision, why.

### 2026-12-10 — Offline bills are saved and flagged, never refused for timing, stock or credit
The customer already holds an offline bill, so `create_offline_sale` only refuses tampered or not-allowed data. Late arrival (long closures), a fast computer clock, stock sold by another counter and credit over the limit are saved and flagged for the owner; a lapsed plan or sign-out only delays sending. Bills carry their store and cashier, so switching store on one computer can't orphan them. GSTR-1 Table 13 lists each invoice series on its own row.

### 2026-12-10 — Desktop app loads the live site; offline is a separate counter page
The Windows desktop app (`desktop/`) loads the live Vercel site when online (because the site relies on Next.js server actions, `src/proxy.ts`, and server rendering) and will switch to a local `app://` Offline Counter page only when the internet drops, keeping desktop updates automatic and avoiding bundling Next.js.

### 2026-12-10 — Bills print what is owed: this bill's balance + the customer's total outstanding
Credit / part-paid bills print RECEIVED and BALANCE DUE (A4, thermal, phone view), and, when the customer owes on other bills too, OTHER DUES (other bills + opening balance) + TOTAL OUTSTANDING "as on <today>". The total comes from the live `customers.credit_balance` (udhaar payments are recorded against the customer, not a bill), so it is labelled "other dues" and dated, never "previous balance": a reprinted old bill would otherwise mislabel bills made after it. The Scan & pay QR still asks for this bill's due only.

### 2026-12-10 — Scan Bill reads for free first; Gemini only as the last option
Scan Bill now runs Tesseract (tesseract.js, inside the same Vercel route, no separate service) before any AI. Free OCR on phone photos misreads digits, so its result is used ONLY when the bill proves itself: every row's qty × rate (− disc) = amount, and the rows add up to the printed net (GST inside the rates or added below). Anything less goes to Gemini, which also answers "is this a supplier bill?" and "is it in English?" (other scripts → owner types the items). A clearly readable picture with no bill words is refused at once without spending AI quota. Why: per-scan cost and key dependence drop for clean printed bills, while a wrong rate or quantity in stock is still never shown as read. Product names have no maths to check them: when a name looks cut short or misread (pen tick over it), the AI is asked and only its names are taken, and only if its rows match ours amount for amount.

### 2026-12-07 — Purchase Bill scan is the one AI feature
The assistant stays AI-free, but reading a printed distributor bill (rotated photos, many layouts) is something a rule-based parser can't do, so Scan Bill sends it to Gemini Flash (OpenRouter fallback). The AI only fills the form; nothing is saved until the user checks it and presses Save, and the DB billing gate still applies.

### 2026-12-02 — Return to Supplier is its own record, not a purchase return
Owner asked for one credit note when sending expired / not-selling stock back. purchase_returns requires a purchase (every report joins it), so opening-stock and imported batches could not be returned, expiry returns matched the LATEST purchase, and each medicine was a separate note. Decision: separate `supplier_returns` (SRET-) written only by `create_supplier_return`: any in-stock batch, many lines per note, credit per unit defaulting to net cost + GST (same basis as purchase returns) but editable because distributors credit at their own rate, supplier balance reduced through a ledger adjustment row. The purchase return stays for returns against a specific invoice.

### 2026-12-02 — The counter may change a line's rate (bounded), the one exception to server pricing
A store owner asked to change a product's rate while billing. create_sale had ignored any client price so a tampered request could not change prices. Decision: accept an optional per-line `unit_price`, validated in the database (> 0, never above the batch MRP, which is also the legal ceiling) and used for that bill line only; without it pricing is unchanged. Allowed for every role that can bill, because a line discount of up to 100% was already open to them, so this adds no new power. The cart sends it only when it differs from the price the line was added at, so untouched lines and old held carts behave exactly as before.

### 2026-11-24 — The assistant runs without AI
There is no AI API key, so every chat message failed ("AI service busy") and left empty bubbles. Decision: the widget answers everything locally with keyword intents (`lib/chat-offline.ts`) mapped onto the read-only `chat-quick-data` server actions, plus canned how-to / page-info / navigation replies, follow-up buttons and spelling-tolerant name search (`lib/chat-answers.ts`). No model, no per-message cost, nothing to go down. Trade-off: no free-form questions or summaries; unmatched messages are tried as a medicine, then a customer, and are counted in `chat_misses` (/admin/chat-misses) so the common ones become rules. `/api/chat` is left in place but nothing calls it.

### 2026-11-24 — Dashboard: expired stock is its own red alert; money in AND out; profit on desktop; self-refreshing
"Expiring in 30 days" had silently included batches already past expiry, so "expires in 3 weeks" and "illegal to sell today" shared one amber number. Expiry counts are now 0..N days and expired stock on the shelf gets a separate red alert above everything, naming the most overdue batches (value at cost only when every batch has a cost: never a partial total that looks complete). The dashboard showed what customers owe but not what the store owes; payables now sit beside udhaar with a net-balance bar. Desktop shows today's profit like the phone (one cached computation for both). A counter PC leaves the dashboard open all day, so it re-reads itself every 5 minutes while visible (router.refresh keeps client state) and says when it last did.

### 2026-11-24 — The store day is the India day; numbering locked; checkout idempotent in the database; assistant limited per user
A bug hunt found the DB's UTC `current_date` (and the billing screen's `toISOString()` date) let a batch that expired yesterday be sold, FEFO-first, from 00:00 to 05:29 IST, and dated invoice numbers by UTC. Decision: one store-day function each side (`private.store_today()`, `todayKeyIST()`), never the session date. Numbers stay count-based for continuity but go through one generator under a per-store advisory lock that skips taken numbers (an advisory lock, not a sequence, because numbers restart daily per store and existing ones must not change; same pattern as subscription receipts). The checkout request id moved INTO `create_sale`'s INSERT behind a per-request lock: an id written by a later UPDATE can't stop an overlapping retry. The assistant gets a DB-counted per-user limit (memory doesn't survive Vercel instances) that fails open, so a counting fault never takes chat down.

### 2026-11-18 — One GSTR-1 engine, Excel for the offline tool, no portal JSON
All GSTR-1 tables come from `lib/gstr1.ts`, built from each bill's stored header tax (the printed invoice), so they reconcile with the registers. The old export recomputed tax per line (could differ by paise from Accounts), used UTC month edges (1 Dec 01:00 IST bills fell into November), read only the first 1000 bills, mixed all stores for a platform admin, emitted invalid UQCs (STR/BOT), filed missing HSN as 3004, had no CDNR, and its JSON filed every B2B sale as B2C with a hard-coded fallback GSTIN. We ship the offline tool's Excel layout plus a Checks sheet instead of portal JSON: the offline tool validates and generates the JSON, so a schema mistake on our side can't reach a filing silently.

### 2026-11-18 — Database errors are logged at the Supabase client, not per action
Server actions catch DB errors and return friendly codes, so failures never reached the error log. Wrapping `global.fetch` of the server/admin clients (`watched-fetch.ts`) covers every action at once and only logs unexpected codes (schema, data, timeout, 5xx); business-rule exceptions (P0001) are expected, except where an action had no friendly message for them (`reportUnmappedRpcError`). Kept first-party (no Sentry) because Sentry slowed cold starts.

### 2026-11-18 — Pricing-era cutover lives in one SQL function
`private.is_old_pricing_era()` replaces three literals that used two different forms (one was a DATE read in the session time zone). Explicit UTC, matching the TS constant. Proven identical in a rolled-back live transaction before proposing it.

### 2026-11-12 — "Credit" payment mode is enforced in the RPC; email payment table follows the split rule
`update_sale_payment` now refuses mode `credit` when nothing would be owed (was a dialog-only check). Part payments on cash/UPI/card bills stay valid by design, and the `note is null` ledger filter stays because noted rows are sale-return refunds. The daily summary email moves a split bill's cash share into the cash row in TypeScript (not by rewriting the large `daily_summary_data` SQL function) so it matches the dashboard.

### 2026-10-28 — First-run is a real onboarding; signup must not depend on a stale session

Decision: a never-billed store now opens on a focused welcome screen instead of an empty dashboard, "skip" is remembered per store, and the proxy verifies with the server that a "signed-in" visitor on login/signup still exists. Why: a tester saw "no onboarding" (a browser-wide skip cookie hid the checklist) and could not reach /signup after their account was deleted (token still valid, proxy bounced them to the landing page). Welcome email rewritten to welcome first, then guide.

### 2026-10-27 — Fairer trial clock, install prompt

Decision: the free trial's 14 days start at the first bill (capped at day 7 after signup) instead of at signup, and returning phone users get a one-time "put RxSync on your phone" banner. Why: stores that sign up one day and load data days later were losing trial days before they had billed once; an icon on the home screen is the cheapest way to bring an owner back daily without a paid messaging API. Not done: web push (needs a service worker, which the app deliberately does not have).

### 2026-10-27 — Onboarding: required phone, three ways to start

Decision: made the owner's mobile number required at signup and first-time setup (existing stores untouched), and gave the empty-store checklist three ways in: import, add by hand, or have us set it up over WhatsApp. Why: stores that stall right after signup cannot be reached without a number; the "set it up for you" path lets you do the import yourself for stores that do not know how. Kept confirm-password (not part of this change); the free-trial clock was already in the header badge, so only a plain-words line was added to the checklist.

### 2026-10-27 — Retention: show the month, do not rebuild the e-mail

Decision: kept the existing daily summary e-mail (verified live) and added an in-app "This month with RxSync" card (sales vs the same stretch of last month, bills and days billed, udhaar collected, new customers). Why: owners keep a tool that visibly earns its fee; the same-stretch comparison avoids a misleading "down 80%" on the 5th. Not done: automatic e-mails to stores with no sales (outward-facing, shares the Gmail daily cap; the admin Store Health nudge by WhatsApp covers it by hand).

### 2026-10-27 — Onboarding: opening-stock sheet, not a starter list

Decision: fixed the new-store stall at "medicines loaded, no stock" with a one-page opening-stock sheet (idempotent server action over the existing `adjust_stock` RPC), a banner on Inventory until the first sale, a progress bar on the setup checklist, and a Skip that only pauses the checklist for 3 days. Why: of 11 live stores only 2 bill regularly; stores with medicines but no stock can never bill, and entering a purchase line by line is too heavy for a first day. Rejected: a built-in "common medicines" list (the only candidate source is random brands; a wrong name or GST rate is worse than none), and sample/demo data (would mix into real books in the shared database). The admin Store Health page already covers who is stuck and the WhatsApp nudge.

### 2026-10-22 — Night build 2: accounts, customer upgrades, owner tools; phone UI polish

Decision: shipped accounts (cash book with day lock, cheques, GST working-paper export, payables), customer health profile/promises/statements/birthdays/feedback/health services, and owner tools (global search, digest with anomalies, store health, monthly target, owner-only backup), all with additive RLS-tested migrations and a prod-build browser QA by two agents. Why: highest-value features that need no external service. QA caught and fixed: wrong discount % in the digest (stored subtotal/tax are already after discount), item-level discounts never flagged, payables CSV date a day early (UTC vs IST), sidebar sub-item highlighting, phone layout issues. Owner feedback applied the same day: one slim target+health card low on the dashboard, reports phone picker, 2x2 grids, clearer needs-attention marker. Deferred: billing/purchasing extras, wave 3, anything needing paid APIs/hardware.

### 2026-10-22 — Night build 1: insights, ageing, orders/shortbook, compliance registers

Decision: shipped the feature groups that need no outside service (no WhatsApp API, keys or hardware): stock/money insights, outstanding ageing, shortbook + smart reorder + purchase orders, and the compliance registers, with additive-only migrations applied to the shared live DB through a guarded script. Why: highest owner value for the least regression risk. Dead-stock bug found in QA (recently sold items listed as dead) fixed with a regression test. Deferred: accounts, customer upgrades, owner tools, billing/purchasing extras, offline billing, multi-branch, home delivery, anything needing paid APIs. Parallel build agents hit the account usage limit once; work was saved on disk and resumed.

### 2026-10-22 — Admin gets the same hamburger drawer (no horizontal tabs)

Decision: the admin panel's horizontal chip strip was replaced by the shared header hamburger opening a grouped right-hand drawer below md (sidebar stays at md+). Why: the hamburger fired an event only the main app listened to (dead in admin) and the owner dislikes horizontal tab menus. The in-page "All stores" link was removed: the header arrow already goes back to wherever the admin came from.

### 2026-10-22 — Phone menu moved to the header; chart entrance animations

Decision: on phones the "More" bottom tab became a hamburger beside the profile avatar that opens a right-hand drawer (assistant, all sections, settings, sign-out); the bottom bar gained Customers as a 4th tab. Why: owner asked for the menu in the header; right-hand drawers under the thumb-reach hamburger are the common pattern, rows are 44-56px for touch, sign-out is pinned so it never scrolls away. Charts animate when scrolled into view (line draw + glowing end dot) because the owner wants the dashboard to feel alive; all motion honours prefers-reduced-motion.

### 2026-10-21 — New dashboard design on desktop and phone, as two separate designs

Decision: the slate/emerald dashboard (design-previews/dashboard-desktop.html) is built as `.rx-theme`-scoped components. Desktop (>=1024px) gets the multi-chart layout; phones/tablets keep their layout and features, recoloured, plus a few phone-only additions. The two views live in separate files on purpose. Why: the owner chose the new look for both, but merging the layouts would make every later change fight both. UPDATE same day: the owner asked for the new palette across the whole application, so the base tokens (:root/.dark), hard-coded hexes, fonts (Inter), the sidebar/header/mobile menu and email/manifest colours were all switched; the scoped `.rx-theme` approach was removed. Items in the task doc with no data behind them (shortbook, salt margin) were left out rather than faked; "H1 audit" became an Rx-register completeness check.

### 2026-10-15 — Refill reminders screen

Marg advertises auto prescription/refill reminders; RxSync already had WhatsApp bill and udhaar sharing but nothing for refills. Added `/dashboard/refills`: derived from existing bills (no new data entry, no tables, no WhatsApp Business API), the pharmacist sends a one-tap wa.me reminder. Cycle rule = median gap between a customer's purchases of the same medicine, 14-100 days, so it finds real repeat buying instead of guessing from medicine names.

### 2026-10-15 — Drug catalog loader + purchase-line GST sync

Both lists were then loaded live on 2026-10-15 at Suraj's request (reversible by source tag). Shared drug catalog gets a dry-run-by-default loader for the junioralive GitHub dataset (rows tagged by source so the load is reversible; dataset provenance still unverified, accepted by Suraj). Purchase lines can now also update the medicine's saved GST, since the line value alone never reached sales bills. ABDM Drug Registry API access requested via sandbox ticket (no answer yet).

### 2026-10-15 — Medicine import resolves GST per row; GST check screen added

Test stores showed 0% GST on bills because a bulk import with no GST column silently saved every medicine at 0% (bills use the medicine's stored rate; billing code was unchanged). Import now decides GST per row (file value, else 5% for HSN 3003/3004, else the owner must choose; no blind default); `/dashboard/inventory/gst-check` finds and bulk-fixes mismatches (HSN 3003/3004 => 5%, per the 22 Sep 2025 GST cut). Past bills are never altered.

### 2026-10-13 — Subscription GST switched off until RxSync has a GST registration

Suraj: "i dnt have gst no yet". An unregistered business must not charge GST, so `GST_PERCENT` in `src/lib/plans.ts` is 0 and customers pay the flat package price (₹5,299 / ₹9,999). Checkout (Razorpay), the admin payment dialog, receipts, renewal emails and the FAQ follow the constant; the landing pricing text now says "These are the final prices. No GST is charged for now." (fixed wording, not conditional). This supersedes the 2026-10-12 "prices are before GST" entry below. To switch it back on after registering: set `GST_PERCENT = 18`, set `COMPANY_GSTIN` (receipts become tax invoices), and rewrite the landing/FAQ GST wording.

### 2026-10-13 — Own error log instead of a vendor SDK; touch devices get a header assistant button

Sentry was removed for slowing builds, so crashes are now recorded in our own `error_logs` table (one row per distinct bug with a counter) and shown in `/admin/errors`; server errors only in production. The floating assistant button is hidden on touch devices (`pointer: coarse`, so iPads count) because it covered primary buttons; a small header icon opens it instead.

### 2026-10-15 — Razorpay: upgrade with credit, idempotent activation, billing history

A live test showed money taken but the plan still Free (the guard trigger blocked the DEFINER function). Fixed, and the flow was rebuilt around one server-side quote: upgrading 6->12 months charges the 12-month price minus the unused value of the 6-month period and starts the 12 months today (stacking would make the customer pay for 18 months); 12->6 is refused because it would take staff logins away; same-package renewals stack after the current end date. Activation is idempotent and shared by verify, webhook and a reconcile check so a closed tab or a dropped connection self-heals; the confirmation email is claimed once in the database.

### 2026-10-15 — Package prices lowered to ₹3,999 (6 months) / ₹5,999 (12 months)

Suraj's call, from ₹5,299 / ₹9,999. GST is still off (`GST_PERCENT = 0`), so these flat amounts are what customers pay, including through Razorpay. Only `PLAN_PRICE` in `src/lib/plans.ts` changed: landing cards, FAQ, renewal emails, admin dialog, payments page, MRR estimates and the Razorpay order amount all derive from it. The yearly saving is now ₹1,999 vs two 6-month plans, and the 12-month plan works out to ₹500/month (6-month ₹667). Payments already recorded keep the amount actually paid; Razorpay orders created at the old price still verify against their stored amount.

### 2026-10-13 — Package prices raised to ₹5,299 (6 months) / ₹9,999 (12 months)

Changed from ₹2,999 / ₹4,999 (still before 18% GST; GST-inclusive ₹6,253 / ₹11,799). Only `PLAN_PRICE` in `src/lib/plans.ts` holds the numbers; the landing pricing cards (en/hi/mr), the FAQ page (now built from the constants instead of hardcoded text), the admin record-payment dialog, renewal emails, the admin WhatsApp renewal text and MRR estimates all derive from it. Derived figures moved with it: 12 months now saves ₹599 over two 6-month packs (was ₹999), about ₹833 a month on the 12-month plan, ₹883 on the 6-month. Payments already recorded keep the amount that was actually collected.

### 2026-10-12 — Subscription prices are before GST; refund policy page removed

Package prices (₹2,999 / ₹4,999) are quoted as "+ GST" everywhere and the admin payment dialog pre-fills the GST-inclusive amount to collect. The `/refund-policy` page was an unfinished placeholder (blank refund window), so it and every link to it were removed rather than shipping a policy nobody had decided; cancellation wording in Terms/FAQ no longer references it.

### 2026-10-12 — Two prepaid packages; device and staff-login limits are the only difference

Sold as 6 months (₹2,999) or 12 months (₹4,999, saves ₹999) — no monthly plan. Every feature is in both so nothing the landing page promises is gated; the 12-month package adds a second computer and staff/accountant logins. Limits are enforced per account by device class (computer vs phone) with an "end the other session?" prompt rather than a hard block, so a crashed counter PC never locks the owner out. Stores without an explicit package (trial, manual grants, existing customers) keep full access.

### 2026-10-12 — Dashboard text size is a per-device root-font-size scale, not a flat +2px
Users found the UI small, and it reads differently per machine (Windows display scaling, system-ui = Segoe UI vs Roboto, Devanagari looks smaller). Four levels (Standard 100% / Comfortable 112.5% / Large 125% / Extra large 137.5%) set the root font size, so all rem-based Tailwind sizes, spacing and icons scale proportionally; a flat +2px would distort the hierarchy. The 119 `text-[Npx]` literals in dashboard code were converted to rem first (identical at 100%), otherwise the smallest text would not have scaled. Stored in a cookie (like the locale) so the server renders the right size with no flash; applied only where the dashboard's `data-text-size-root` marker exists (`html:has(...)` in globals.css), so landing/login/admin and printed bills are untouched. Phones cap Extra large at Large; Hindi/Marathi get +6.25% because Devanagari renders smaller.

### 2026-10-12 — Barcode input is resolved directly, not through the search-results list

A handheld gun sends code + Enter faster than the search debounce, so routing scans through the dropdown lost or mis-added items. Barcode-shaped input (plain EAN/UPC or GS1 DataMatrix) now goes straight to an exact `barcode IN (variants)` lookup; unknown codes can be linked to an existing no-barcode medicine (never overwriting one) instead of dead-ending in a toast.

### 2026-10-09 — Returns show on the customer's copy; money/stock writes only through checked functions

Store owners edit or return items precisely so the customer gets an updated bill, so the printed/shared invoice and the
receipt now show each return (returned qty, refund, LESS RETURNS, NET AMOUNT) instead of only the original figures.
The tax invoice's own rows stay as issued, because GST treats a return as a credit note against the original invoice.
A follow-up audit (56 attack attempts) found 24 more holes of the Edit Payment kind: tables the app only ever writes
through RPCs still allowed direct writes, payment rows could carry any sign or a bill link, and NaN slipped through
every ">= 0" check. The rule now: money and stock change only through SECURITY DEFINER functions or narrowly shaped
direct inserts, and every money column has a NaN-safe bound.

### 2026-10-09 — Edit Payment: same guard rails as Edit Bill; Daily Collection counts cash received

A live test saved "paid ₹30,000" on a ₹1,700 walk-in bill. Edit Payment was deliberately open to every staff member
(2026-10-01) with no limits, on the theory that it only fixes a mis-clicked payment mode. In practice it moves real
money between customer ledgers, so it now matches Edit Bill: owner/pharmacist only, a required reason, a history entry
on the invoice, an optimistic lock, and paid capped at the bill total. Bills with a return can't change customer,
because the return's credit row would stay with the old customer. Daily Collection now reports what was actually
collected, not each bill's total under its payment mode, and subtracts walk-in cash refunds. Otherwise the drawer
figure is wrong on every part-paid bill or bill with a return.

### 2026-10-09 — Edit Bill: edit the same bill in place, with history, inside the GST window

Reverses the 2026-10-01 "no line-item editing" call, because store owners kept asking for it. A bill is edited in
place: the invoice number stays the same, and `sale_revisions` keeps a before-snapshot of every edit. We didn't use
cancel-and-reissue because a second bill number confuses the customer. Edits are allowed only until the 10th of the
next month, before GSTR-1 is filed, so a filed return is never contradicted; after that, Return Items is the only
correction. Lines already on the bill keep their billed price, and only newly added lines take today's price, so an
edit can never quietly re-price the bill. Stock goes back to and comes from the exact batch on each line, never a
FEFO re-pick. A bill with a return can't be edited, because returns point at bill lines. A walk-in bill whose total
drops must refund the difference, and a customer bill may keep it as advance. History is on screen only and never
printed. Bill money columns can now only change through the RPCs: a guard trigger blocks the direct UPDATE that the
`sales_update` RLS policy otherwise allowed.

### 2026-10-07 — IGST by trigger; payment links show the live balance

Interstate B2B sales (store and customer GSTIN state codes differ) must carry IGST. A BEFORE trigger on sales moves
the tax between CGST+SGST and IGST, instead of changing create_sale and update_sale_payment, the riskiest code in the
app. The total and taxable value never change, and issued bills are never rewritten. Over-the-counter sales without a
customer GSTIN stay intrastate (place of supply = the store). Customer payment links name only the store and the
customer (HMAC-signed, 30-day expiry). The page always shows the live outstanding balance, so a link sent weeks ago
never asks for a stale amount. Its bill list is FIFO-capped to that balance, because udhaar payments clear the oldest
bills first. The checkout QR can't see the bank, so "Payment received" stays the cashier's confirmation; the optional
UTR field is there for reconciliation.

### 2026-10-07 — Payment QR: read the owner's UPI code and print our own QR, crop only as fallback

Owners asked to put their Paytm/PhonePe QR on bills. Printing their photo would be blurry, inconsistent in
size, and the customer would type the amount. A UPI QR is just text, so the browser reads it and RxSync prints a
fresh QR with the amount due filled in. A manual square crop is the fallback, and the cropped image is printed
as is. Signed merchant codes are printed unchanged, because adding an amount breaks the signature. By default the QR
shows only while money is due on the bill, so nobody pays twice from an old bill. Because this setting decides
where money goes, only the owner can change it, through one audited RPC; a trigger blocks every other path, and
every change emails the owner.

### 2026-10-01 — Renewal reminders escalate by stage, once per period; admin gets a daily brief instead of checking pages

Reminders go to owners at 10:00 IST: 7 days before, due day, grace, final warning, then lapsed. Each stage is
sent once per paid period (or trial end), so a missed day sends today's stage, never a backlog, and paying or
extending starts a fresh cycle automatically. Reminders are claimed before sending and released on failure,
so the 13:00 retry fills gaps without duplicates. Admin can snooze a store (≤60 days) when payment is
promised. The admin brief puts churn risk (stopped or sharply dropping billing), renewals, trials and stuck
onboarding into one morning email, with WhatsApp links. It reuses the Store Health scoring rather than a
second definition of "at risk". WhatsApp is never auto-sent (no API); the email links prefill a message.

### 2026-10-01 — Daily sales email: pg_cron every 15 min, per-store send time, only on days with a sale

Owners get a daily report email (total, payment split, gross profit, top medicines, team, stock alerts)
and nothing on days with zero sales, so the email never becomes noise. Default send time is 11 PM IST,
and admin can change it per store (owners can't, so support controls Gmail load). A time before noon
reports the full previous day, for late-closing stores. Vercel Hobby allows only one cron a day, so
Supabase pg_cron ticks every 15 minutes and calls the app only when a store is actually due. A nightly
Vercel cron is the backup. `daily_summary_runs` (unique store+day, atomic claim) makes double-sends
impossible, and a missed slot is caught up for only 3 hours, so an outage never sends stale reports. Gmail's
~500 recipients/day is shared with login codes, so report sends stop 60 short of the cap. The log stores
the report *data* (not HTML) for exact preview/resend. Code emails store no payload because the code is a secret.

### 2026-10-01 — Subscriptions: manual payments with paid-until + 7-day grace; deletion only after 30-day closure

There is no payment gateway, so payments are recorded by the admin (UPI/bank/cash/cheque). Each payment
moves `paid_until` forward only. A void keeps the record and recomputes. NULL paid_until never expires,
so no existing store could be locked out by the migration. The 7-day grace exists because Indian pharmacies
often pay a few days late, and a hard cutoff would stop billing at the counter mid-day. Permanent store
deletion requires closing first and waiting 30 days, giving the owner time to export or return. Test stores
skip the wait. Payment records and the audit trail survive deletion because they are the platform's own
accounting.

### 2026-10-01 — Merges move history through a balance-carrying trigger; bulk price raises cap at MRP

Merging customers re-points ledger rows rather than posting transfer adjustments, so the kept
customer's page shows each original bill and payment with a correct running balance. To keep
`credit_balance` derived-only, a new AFTER UPDATE trigger moves the row's amount between the
balances instead of the merge writing balances directly. Medicine merge refuses mismatched
pack size or unit, because silently mixing unit counts is worse than refusing the merge. A bulk price
increase is capped at the lowest in-stock batch MRP, because create_sale refuses to sell above
MRP and an uncapped raise would silently break billing for those items.

### 2026-10-01 — Corrections are reversing entries, never deletes or in-place edits

Added Cancel bill, Edit batch, Reverse customer/supplier payment and Hold bill. Cancel keeps
the invoice (status `cancelled`, reason stored) instead of deleting it: GST invoice numbering
must stay gap-free and auditable. Cancel is refused once a bill has any return (whether the
returned part went back as cash or Udhaar is ambiguous); Return Items covers the rest. Payment
reversal inserts an opposite `adjustment` row linked by a unique `reversal_of`, consistent with
the append-only ledger convention. Edit batch covers only batch no./expiry/MRP: qty belongs
to Stock Adjustment and cost to the purchase. Line-item editing of a saved sale was
deliberately not built. Held bills live in per-device localStorage, not the DB, since they
reserve no stock and create_sale re-validates everything at checkout.

### 2026-09-30 — The chatbot's "reorder" action links to a prefilled form, it never writes a purchase record itself

Asked for more chatbot "smartness," one idea was letting it act on a low-stock alert directly
(e.g. draft a purchase order). Scoped that down to a plain deep link — `getLowStockItems` now
returns each medicine's id, and the chat UI renders it as a link to the existing
`/dashboard/purchases/new?medicineId=` prefill (that query param already existed for other
callers). The bot never inserts a `purchases` row itself. Reasoning: a feedback ticket is an
internal support record with no financial consequence if the model gets a detail wrong; a
purchase order is a real business document, so the safer version is "get the user to the right
screen with the right item already selected," not "let an LLM create records for them to find
later."

### 2026-09-30 — The chatbot's GST tool checks one fact (GSTIN present), never filing correctness

Same "more smartness" pass considered a GST-readiness check. Scoped it to a single factual
lookup — is `stores.gstin` set — because RxSync has no real basis to assert GSTR-1/GSTR-3B
filing is correct or complete, and a wrong "you're compliant" from a free-tier model on an
actual tax-filing question is a genuinely harmful failure mode, not just an annoying one. Both
the tool's description and the system prompt say explicitly that this isn't a filing-readiness
verdict and that a real check needs the store's accountant.

### 2026-09-30 — Chat markdown is a small hand-rolled renderer, not a library, and stays a strict subset

The system prompt originally told the model never to use markdown, but it kept producing
`**bold**` and numbered lists anyway (free-tier models don't reliably follow that instruction).
Rather than keep fighting it, changed the prompt to allow a specific subset (bold, simple
lists) and built a renderer for exactly that subset in `chat-markdown.tsx` — plain React
elements, never `dangerouslySetInnerHTML`, so there's no HTML-injection surface regardless of
what the model outputs. Deliberately did not add `react-markdown` (not already a dependency,
and would support far more syntax than the prompt asks for) and deliberately did not
auto-link bare URLs in prose — a model-generated link could be a hallucinated domain, so an
unsupported markdown construct now shows as literal characters instead of silently becoming
something clickable.

### 2026-09-30 — Chat replies in the user's app language via the same locale cookie, not a stored preference

The chatbot always answered in English even for hi/mr users, because nothing in `route.ts` ever
looked at locale. This app has no URL-prefixed locale routing — `src/i18n/request.ts` reads a
plain `locale` cookie — so the API route reads that same cookie rather than introducing a
second source of truth (e.g. a `profiles.preferred_locale` column) for what is already a
single, simple signal elsewhere in the app.

### 2026-09-29 — Feedback reply "seen" tracking via a self-service RPC, not a new RLS policy

Store owners had no way to know an admin had replied to their feedback ticket. The
straightforward fix — let the store update its own `feedback` row to mark a reply seen — would
need a store-side UPDATE policy on `feedback`, but that table has deliberately never had one
(admins are the only writers, by design, from an earlier decision). Rather than loosen that,
added `mark_feedback_replies_seen()` as a narrow SECURITY DEFINER RPC scoped to the caller's own
store, plus a `security_invoker` view to read the unseen count (PostgREST can't filter on a
column-to-column comparison like `store_reply_seen_at < updated_at` directly). Same shape as the
earlier purchase-cost-masking work: definer-style privilege escalation kept as narrow and
auditable as possible instead of broadening a table's general write surface.

### 2026-09-29 — Chat assistant can file feedback tickets itself, gated by an explicit decision framework, not by inferring intent

Extended the existing chatbot so it can turn a conversation into a real feedback ticket instead
of only answering questions. Rather than let the model decide freely when to write data, the
system prompt enumerates four cases (already-possible → explain, don't file; genuine bug →
clarify then file; not-yet-possible → offer, only file if the user agrees; unanswerable question
→ same offer-then-file pattern) with a hard rule to never file silently and never fabricate a
title/description. The tool itself calls the same `createFeedback()` action the manual "Send
feedback" form uses, so this path can't drift from that one's validation or scoping.

### 2026-09-29 — Backfilled empty message ids directly in production instead of only fixing forward

Found and fixed a real bug: `route.ts` never passed `generateMessageId` to the AI SDK's
`toUIMessageStream()`, so every persisted assistant chat message got saved with `id: ""` — any
conversation with 2+ assistant turns then collided on reload, the exact React "duplicate key"
warning a user reported live. Fixing the code stops new bad data but doesn't repair what's
already stored; with only 4 affected rows and one real, kept customer (Avadhut Ayureveda) actively
hitting 3 live collisions, ran a one-off script assigning fresh ids to every empty-id message
in place — additive only, nothing deleted — rather than leaving a real user broken until their
history aged out of the 60-message retention window on its own.

### 2026-09-24 — Verification emails get an animated GIF header, not CSS-only animation

The first version of the code email was plain text with no motion. Asked to make it "more
creative and interactive," the honest constraint is that email clients don't run JavaScript
and Gmail specifically strips `<style>`-based CSS animation on render — so a GIF is the only
motion guaranteed to actually play across clients, with CSS animation layered on top purely as
a bonus for clients that do allow it (Apple/iOS/Samsung Mail). Built the GIF with a small
Playwright+Pillow pipeline (`scripts/email-banner/`) rather than a design tool, so the exact
animation is code-reviewable and regenerable. Embedded it via `cid:` (inline attachment) rather
than a hosted image URL, so the email doesn't depend on a public site URL or image host existing.

### 2026-09-24 — Email verification is mandatory and code-based, sent by the app through Gmail SMTP rather than Supabase's mailer

Self-signup used to mark every email as already confirmed, which (with no password reset and
Google auto-linking by email) allowed pre-registering someone else's address. Suraj required
verification to be mandatory. Chose a typed code over a link because owners open email on
phones, where a link often opens in the mail app's in-app browser and drops the session. Chose
to generate codes with Supabase's admin API and send them ourselves through the support Gmail
account (App Password) instead of configuring Supabase's SMTP: Supabase's built-in mailer only
reaches team members, its email templates and hourly caps live in a dashboard nobody can review
in the repo, and the mailbox and password were already available. Costs: an 8-digit code (the
project's OTP length setting), a ~500 emails/day Gmail ceiling until a domain and a proper email
service exist, and our own rate limiting since Supabase's email limits no longer apply. A repeat
signup for a still-unverified address takes the abandoned account over, so registering an address
first can't lock its real owner out. Wrong codes and code *sends* reuse the existing login
rate limiter (`check_and_record_login_attempt`, under the real email / `resend:<email>` keys)
rather than a new limiter — reusing tested infra over building a second one, accepting its
existing cross-feature side effect: the RPC blocks on email OR ip, so repeated sends/wrong
codes from one IP also lock that IP out of logging in for 15 minutes.

### 2026-09-24 — Code-review pass on the verification/reset flow: closed 4 real gaps, deliberately left 2 as flagged trade-offs

"Check for mistakes" (multi-agent code review) on `HEAD~2..HEAD` converged, independently and
repeatedly, on the same handful of issues — strong signal they were real. Fixed: signup no
longer calls `recordSuccess` before anything is proven (it let anyone wipe their own IP's
failed-login history via the shared RPC's OR-based clear, just by submitting the public signup
form — no verification required); the sign-in `email_not_confirmed` resend is now rate-limited
server-side instead of trusting a client-supplied cookie; a failed password update after a
correct reset code no longer leaves the user authenticated-but-stuck (it was signing them in via
`verifyOtp` before confirming `updateUser` succeeded, and `proxy.ts`'s auth-only-path gate then
blocked their retry — reproduced live, then fixed and re-verified); the verify and reset flows'
pending-email cookie is now scoped per-flow instead of one shared cookie, since two flows on one
browser is a realistic scenario here (shared pharmacy-counter devices), not just a multi-tab
edge case. Deliberately NOT changed: the shared rate-limiter RPC's IP-wide clear-on-success
(pre-existing, also used by plain login — fixing it means a migration to shared auth infra,
which needs Suraj's sign-off, not a unilateral change) and `reclaimUnverifiedAccount`'s
before-proof overwrite (a deliberate trade-off — the alternative reopens the original
permanent-lockout problem verification was built to close). Both are live exposures, just not
fixed in this pass — see the code-review findings for exact detail.

### 2026-09-24 — Removed the landing Savings Calculator instead of relabelling it; checklist is 3 steps with Excel import

Following "do not keep any fake details", a landing-wide audit found the Savings Calculator's
outputs were built entirely from invented coefficients (3 min vs 45 s per bill, 1.5% of revenue
"protected", 12% Udhaar "recovery"), the hero slides promised features that don't exist
(refill alerts, UPI QR codes, dosage guidance) and outcomes nobody measured (60% shorter
queues, 3x faster collection, "trusted by"), and the GST/Schedule H copy overstated exports
that are CSV/JSON and a register that is printed. Rewrote what could be stated truthfully and
removed the calculator section outright — a "savings" widget with no measured basis can't be
made honest by rewording. The first-run checklist went from supplier → medicine → purchase →
sale to medicine (add or Excel import) → opening stock → sale, because the Excel import already
brings opening stock and forcing a supplier and a purchase on an import-first store was the
wrong path.

### 2026-09-24 — Signup/login/landing-journey copy may only state what the code verifiably does

Suraj asked whether new-owner self-registration is easy, then said "do not keep any fake
details". The review found the signup page promising a "200,000+ medicine database" (no such
database exists; a new store starts with zero medicines), "Instant 30-Second Account Setup",
"256-Bit Encrypted Portal" (on signup, login and onboarding), a login-page "0.2s POS" chip, and
a landing demo showing a Drug License field (the product has none), a fake Store ID, a
"Verified" badge, a "Complies with Drugs & Cosmetics Act 1945" line, and invented import
counts and ₹ totals. All removed rather than softened, following the 2026-09-21 precedent;
each remaining claim was checked against the code first (GST slabs 0/5/18, Excel import with
opening stock, the real GSTR-1/3B export types, per-store data isolation). Same principle
applies to any future marketing or auth-flow copy: grep for the feature before writing the
sentence.

### 2026-09-21 — Marketing/legal copy: removed the "100% GST Compliant" claim outright and hid legal-page placeholders, rather than softening either

A customer's AI-generated review of RxSync flagged the unqualified "100% GST Compliant" claim
and the visible `[Company Legal Name]`/`[Registered Address]` bracket placeholders on
privacy/terms as real risks. Suraj's call on both: remove the GST claim entirely (not soften
it — "we are not GST yet" in the sense that the platform hasn't had this independently
verified) and stop showing the placeholder brackets rather than leaving them visible until
real registered-business details exist. Chose "RxSync" as the operating name in the legal
pages (true, it's the real product name) over inventing a fake legal entity name, and
collapsed the Grievance Officer block to an email-only contact rather than a fabricated name —
both still need real values filled in eventually for genuine compliance, this only stopped the
pages from visibly announcing they're incomplete. Also picked up three of the review's other
flagged gaps that were both doable and important within the current stack same day: a
pharmacist-facing FEFO batch override in Billing, an 80mm thermal-receipt print route
(previously only A4 existed), and audit logging on purchase edit/delete (previously
untracked). Full technical detail and the list of what was reviewed-but-deliberately-not-built
this pass (bulk import beyond medicines, PO/GRN, payment gateway, granular permissions, etc.)
is in brain.md's 2026-09-21 Current status entry.

### 2026-09-21 — Fixed nav "click confusion" via Suspense-split layout + loading.tsx, not a Cache Components migration

Diagnosed why mobile taps felt unresponsive: no `loading.tsx` existed anywhere in the app,
and `dashboard/layout.tsx`'s `cookies()`-backed auth/store lookup blocks every sibling
navigation under it — documented Next.js behavior without Cache Components enabled. Chose
the additive fix (split the layout's non-gating queries into Suspense boundaries, add
per-route loading skeletons, add instant tap feedback via `useLinkStatus`, add a reusable
`loading` prop on `Button`) over enabling Cache Components / restructuring around Suspense
for the gating queries themselves — the latter would mean rearchitecting the exact code path
that enforces the billing/suspension gate, a much larger and riskier change than this
complaint warranted. Full technical breakdown in brain.md's Current status.

### 2026-09-07 — Chatbot tools scoped by RLS + explicit store_id, persistence via basic pattern not resumable-streams

Gave the chatbot tool-calling access to live store data (low stock, expiring batches,
today's sales, a customer's credit balance) and server-side conversation persistence, both
requested as explicit follow-ups after the initial ship. Two scope decisions worth
recording: (1) tools query through the same RLS-scoped Supabase client every server action
in this app already uses, with an explicit `.eq("store_id", storeId)` on top matching
`dashboard/page.tsx`'s existing convention — deliberately not using the service-role/admin
client, so a bug in a tool's query logic can't leak another store's data; RLS is the real
boundary, the app-level filter is defense-in-depth. (2) Persistence uses the AI SDK's basic
"save messages after each turn" pattern, not its separate resumable-streams feature (which
needs Redis + a stop endpoint) — the actual requirement was "survive a page refresh," not
"resume an in-progress generation after a disconnect," so the heavier feature would have
been unjustified scope. One user's chat history is private to them (RLS on `user_id =
auth.uid()`), not shared with the rest of their store's staff.

### 2026-09-07 — In-app AI chatbot pinned to a specific free OpenRouter model, not `openrouter/free`

Built via the Vercel AI SDK (`ai` + `@ai-sdk/react` + `@openrouter/ai-sdk-provider`),
configured through `OPEN_ROUTER_MODEL`. That env var was originally set to `openrouter/free`,
which turned out to be a real OpenRouter alias but a dangerous one for a chatbot: it randomly
routes each request across *every* free model OpenRouter hosts, including non-chat ones —
live-tested and caught it returning a content-moderation classifier's output ("User Safety:
safe") instead of an actual reply. Switched to a pinned model (`google/gemma-4-31b-it:free`)
with an explicit fallback list via `providerOptions.openrouter.models`, since free-tier models
were also independently confirmed to genuinely rate-limit (429) under light real traffic — the
fallback isn't defensive-programming theater, it reproduced and fixed a real failure within the
same test session. Whoever changes `OPEN_ROUTER_MODEL` later should re-verify against
OpenRouter's live `/api/v1/models` list rather than trusting a remembered model ID — that list
changes often and this class of failure (wrong model type, not just wrong availability) is easy
to miss without an actual test message.

### 2026-09-07 — Reversed course: Google Sign-In rebuilt on the Firebase SDK after all

After the Supabase-native build below shipped, Suraj went through the actual setup —
Supabase's Redirect URLs list plus a separate Google Cloud Console OAuth client with its
own authorized-redirect-URI entry — and explicitly asked to switch to Firebase instead,
having weighed the tradeoff discussed at the time (smoother one-time setup + no
Google-Cloud-Console hop on Firebase's side, vs. keeping everything in one identity
system). Rebuilt as: Firebase (`signInWithPopup`) handles the Google popup and returns a
Google ID token client-side, which is then handed to
`supabase.auth.signInWithIdToken({ provider: 'google', token })` — a direct token
exchange, not a redirect flow, so no `/auth/callback` route or `proxy.ts` allowlist entry
is needed at all (both deleted, along with the now-unused `signInWithGoogle` server
action). `/onboarding` and its `dashboard/layout.tsx` gate needed zero changes — they key
off Supabase session/profile state, not how the session was created. New requirement this
introduced: the app's CSP needed `apis.google.com` (script-src), a new `frame-src`
directive for Firebase's auth-relay iframe, and a few `*.googleapis.com` origins on
connect-src — none of that existed before since the app had no reason to load
cross-origin auth UI. See brain.md's 2026-09-07 status entry for the full file list.

### 2026-09-07 — Google Sign-In built on Supabase's native Google OAuth provider, not the Firebase SDK (superseded same day, see entry above)

Suraj had already created a Firebase project and pasted its web SDK config (`initializeApp`
+ `getAnalytics`) as the planned MFA replacement (see the entry below). Firebase Auth is a
separate identity system from Supabase Auth, and this app's `profiles`/RLS/store-scoping/
audit-logging all key off `auth.users` — routing Google sign-in through the Firebase SDK
directly would create users with no `profiles` row and no store, needing a
`signInWithIdToken` bridge to reconcile the two systems for zero real benefit. Instead: the
Google OAuth Client ID/Secret that Firebase auto-generated goes straight into Supabase
Dashboard → Authentication → Providers → Google, so sign-in is `supabase.auth.signInWithOAuth`
end to end — no `firebase` npm dependency, one identity system, and every existing
owner/staff account keeps working unchanged (Supabase auto-links a Google identity to an
existing `auth.users` row by matching email). A brand-new Google email has no `profiles`
row, so it's routed to a new mandatory `/onboarding` step that collects just the store name
+ phone Google can't supply, then creates the store/profile the same way `signup.ts` does.
See brain.md's 2026-09-07 status entry for the full file list.

### 2026-09-07 — Removed TOTP MFA (App-Based 2FA) entirely; Firebase Google Auth planned as its replacement

A store owner (kishorrmokashi@gmail.com) enrolled 2FA, signed out, signed back in, and hit
an infinite `ERR_TOO_MANY_REDIRECTS` loop on `/dashboard` — confirmed via Supabase's own
audit trail that they never even reached the MFA code-entry screen. Root cause wasn't
pinned down (live reproduction was blocked by an unrelated dev-environment issue), and
since the plan is to replace password+TOTP with Firebase Google Auth anyway, the call was
to remove the feature rather than keep debugging a system about to be replaced. All
MFA code, UI, and i18n strings deleted; `proxy.ts`'s aal1→aal2 gate removed; the one
real user's enrolled factor + recovery codes cleaned up directly (unblocks their login
immediately). See brain.md's 2026-09-07 status entry for the full file list. Firebase
Google Auth itself is not yet built — that's the next auth work on this project.

### 2026-09-04 — Landing page: scroll-snap sections use `snap-proximity` as the base, `sm:snap-mandatory` as the upgrade

Enabling scroll-snap on mobile (it was `sm:`-only, so phones under 640px had no snap at all)
surfaced why `mandatory` wasn't used there already: several sections run 2-3x viewport-tall in
a single mobile column (the demo widget, before/after), and mandatory snap fights a user
mid-scroll through a tall section. `proximity` only snaps near a boundary, leaving free scroll
inside tall sections; `mandatory` is kept from `sm:` up, where sections are closer to one
viewport and the crisper locked-in feel is confirmed working. Convention going forward: any new
full-bleed section on this page needs `scroll-mt-32 md:scroll-mt-24` on its `id` element (128px/
96px, measured against the fixed header + mobile quick-nav bar's actual heights) or anchor
navigation will scroll its heading behind the fixed header — this is what broke on every
section before this fix. Full detail in brain.md's 2026-09-04 landing-page-audit entry.

### 2026-09-04 — Barcode auto-fill's real bug wasn't the scan feature, it was a pre-existing CSP gap; fixed and traced back

Suraj tested the new camera scan in Inventory and reported it only filled the barcode
field and did nothing else. Two things were true at once: the scan handler genuinely
wasn't calling the existing "Auto-Fill" lookup (a real gap in that morning's work, now
fixed — scanning calls `handleBarcodeAutoFill` with the decoded value directly, since
reading state right after `setBarcodeVal` would hit a stale-closure bug), and once that
was fixed, it exposed the actual root cause: `next.config.ts`'s CSP `connect-src` never
allowlisted `world.openfoodfacts.org`/`world.openbeautyfacts.org`, so the browser was
silently blocking every fetch `barcode-lookup.ts` ever made — not just from the new scan
path, from the original manual "Auto-Fill" button too, since 2026-08-31. Added both
domains to `connect-src`. Confirmed with a real network round-trip in a live browser
(not just code inspection): a fictional barcode now correctly 404's from both APIs
instead of failing with a CSP `Failed to fetch`, and a real product barcode (Nutella
400g) correctly auto-fills Name/Company end-to-end. Also means the original 2026-08-31
verification of this feature ("two of three test barcodes 404'd, one mismatched") was
almost certainly not run against this CSP as the browser actually enforces it — a CSP
block throws before a request is ever sent, it doesn't come back as a 404 or a wrong
product. Full detail in brain.md's barcode-scanning status notes.

### 2026-09-04 — Fixed a real open-redirect bug; caught the landing page being overwritten with fabricated content a second time

Asked to audit the app for redirection issues and logical bugs. Found the `?next=` param
used to send a user back to where they were after login/MFA was validated with
`next.startsWith("/")` — which still accepts `//evil.com`, a protocol-relative URL browsers
resolve to a different host. A crafted `/login?next=//evil.com` link would authenticate the
user normally and then silently redirect them off-site, a real phishing setup rather than a
theoretical one. Consolidated the fix into one shared `isSafeRedirectPath()` helper
(`lib/utils.ts`) used at all three places this check existed (`signIn` server action, the MFA
challenge page, the MFA challenge form) instead of patching three separately-drifting inline
checks — the exact kind of duplication that let the mfa-challenge-form.tsx copy go unnoticed
the first time this logic was written. Separately, found `src/app/page.tsx`/`globals.css` had
been overwritten *again* with the same fabricated "B2B Enterprise SaaS" content from the
incident below — uncommitted, on top of the real already-committed rebuild. Stashed the
fabricated version (recoverable, not deleted) and restored the real one from `HEAD` rather
than rebuilding a third time from scratch, since the good version was already sitting in git
history.

### 2026-09-04 — Landing page overwritten with fabricated content by another session; rebuilt, expanded, and the scroll-animation lesson learned twice

A separate Gemini session replaced the real landing page (built earlier the same day, see
below) with a generic "B2B Enterprise SaaS Platform" pitch carrying invented numbers
(`₹10Cr+ Sales Processed`, `500+ Active Stores`, `99.99% Uptime` — none true; ~3 real stores
exist and there's no payment gateway) and stock imagery with the wrong product name, a
Western placeholder name, and dollar-currency figures on a rupee-only product. Suraj caught
it from a screenshot and asked for a rebuild. Rebuilt from scratch rather than adjusted —
every fabricated element was removed outright, restoring the "no invented claims" standard
already in place for this page. Then expanded it per Suraj's request for something longer,
more useful, and more animated: added a "See the math" section showing FEFO batch-picking
and reverse-GST calculation concretely, a per-role breakdown (copy checked against the actual
`canEditInventory()` logic, not guessed), and an FAQ teaser pulled from the real `/faq` page.

Also tried a scroll-linked reveal animation (CSS `animation-timeline: view()`) a second time,
having already hit this exact failure mode once that day with a JS IntersectionObserver
version. A full-page screenshot caught the identical symptom again — content stuck invisible
outside a genuine incremental scroll. The fix isn't "avoid this API," it's a design rule:
never gate whether content is visible on scroll position, only decorative effects layered on
top of content that's already fully visible without them. Applied that rule to build one
scroll-linked effect that's safe by construction (a colored progress overlay on the "day at
the counter" timeline's already-visible base line) and verified it actually tracks scroll
position, not just that it doesn't break anything.

### 2026-09-04 — Added camera barcode scanning, mobile-only; relaxed the site-wide camera lockdown to do it

Suraj asked whether barcode scanning actually works on a phone — it didn't: the only
scan path was a physical USB/Bluetooth keyboard-wedge scanner typing into a text field,
which brain.md already flagged as a gap from the original barcode-auto-fill pitch.
Added real camera-based scanning (`@zxing/browser`) gated to phone/tablet browsers only,
in both Billing's search bar and Inventory's Add Medicine barcode field — desktop keeps
the keyboard-wedge-only flow untouched, since that's the realistic counter setup there.
While verifying it live (not just code review), found the actual reason it would have
failed on a real phone regardless: `next.config.ts` sets a blanket
`Permissions-Policy: camera=()` on every route, which blocks camera access at the
browser level before any permission prompt. Relaxed to `camera=(self)` — still blocks
any third-party/cross-origin embed, only allows the app's own pages. Verified with a
real generated EAN-13 image fed into a headless browser's fake camera device: zxing
decoded it correctly and the value flowed through both existing lookup paths
end-to-end, not just a UI smoke test.

### 2026-09-04 — Trial-to-Pro upgrade stays manual (no payment gateway yet); WhatsApp, not in-app bank details

Confirmed with Suraj: since there's no Razorpay/Stripe integration yet, upgrading a store
stays a manual, human-in-the-loop process — customer reaches out, Suraj confirms payment
happened, then manually flips the store to Pro from `/admin/stores` (that admin action
already existed). Wired his real WhatsApp number into the two places a customer actually
hits this decision (the trial badge's upgrade dialog, and the trial-ended page), replacing
a dead placeholder number that had been removed for exactly this reason on 2026-08-31.
Suraj also shared his UPI ID and full bank transfer details (account/IFSC/SWIFT) — decided
not to render any of that into the app itself. A customer-facing page's HTML/JS is visible
to anyone via view-source, including someone who never intends to pay, and there's no reason
to expose a personal bank account there when the WhatsApp conversation it starts is already
the right channel to share payment details directly. If a real gateway gets integrated
later, this whole manual path (both UI surfaces, plus the admin-side manual activation
button) gets replaced, not extended.

### 2026-09-04 — Built a real public landing page at "/"; found and fixed a self-inflicted invisible-content bug before shipping it

Asked to replace the bare `/` → `/login` redirect with an actual marketing page showing the
product's features and onboarding flow "in a graphical presentation," plus an explicit ask
to make the time-saved/ease-of-use case concretely rather than vaguely. Decided against
inventing a new visual language for this — reused the already-established cream/sage tokens,
Bricolage Grotesque heading face, and the exact `Rx`/`Sync` wordmark treatment from the login
page, so the new page reads as the same product rather than a bolted-on marketing site.
Chose a "How it works" step sequence styled as a printed receipt strip (perforated edges,
dotted leaders, monospace captions) as the one distinctive/signature element — it's a direct
reference to what this product's own daily output actually looks like, not a generic
numbered-circle timeline. For the time-saved ask specifically, chose a concrete before/after
comparison (paper register vs. instant lookup, manual GST math vs. auto-calculated, etc.)
over a fabricated stat like "saves 3 hours a day" — nothing in the app measures that, and
inventing a number would be a false claim in a real product's own marketing copy.

Required a middleware change, not just a new page: `proxy.ts` redirected any unauthenticated
request to a non-public path straight to `/login` before the page component ever ran, and
`/` had never been in the public-paths list (there was no landing page before, so it never
needed to be). Added `/` to `ALWAYS_PUBLIC_PATHS` — confirmed the existing `matchesPath`
prefix check can't accidentally over-match other routes from that entry (it requires a
literal double-slash to match anything besides the exact root).

**Self-caught a real bug via the frontend-design skill's own "screenshot and critique"
step**: the receipt-strip reveal was originally an IntersectionObserver-gated client
component — looked fine reasoned about abstractly, but a full-page Playwright screenshot
came back completely blank (every step stuck at `opacity: 0`), because the observer never
fired in that capture mode, and a manual scrolled screenshot was still timing-fragile.
Rewrote it as a plain server component with a pure CSS `@keyframes` stagger instead — no
JS dependency at all, `animation-fill-mode: both` guarantees it resolves to fully visible on
its own regardless of scroll timing, and it respects `prefers-reduced-motion` (the JS
version never did). Re-verified with fresh screenshots (desktop, scrolled, 390px mobile)
after the fix, not just re-read the code. Deliberately English-only for this first pass —
translating marketing copy before it's likely to get revised would mean re-translating it;
flagged as a known gap, not silently skipped.

### 2026-09-03 — Fixed the admin title-duplication regression at its root cause; narrowed the Salt Substitute Finder to composition-only matching

Two separate asks: audit yesterday's Gemini admin-panel work for mistakes, and separately
audit the app broadly for "logical improvements." Both surfaced real, now-fixed issues.

**Title duplication**: yesterday's admin-panel pass made `page-intro.tsx`'s `<h1>` visible
(previously `sr-only`) to fix a genuine bug — `admin/layout.tsx` hardcoded one static
`AppHeader` subtitle for every `/admin/*` route. But `PageIntro` is shared across 21 pages,
and the other 16 already show a correct per-route title via `HeaderTitle` (keyed off
`usePathname()`) — so Inventory/Billing/Purchases/Customers/Suppliers/Reports each started
rendering their own title twice, stacked. Decided to fix the actual root cause rather than
special-case `PageIntro` with a new prop: extended `HeaderTitle` to also cover `/admin/*`
routes (plain English, matching `admin-sidebar.tsx`'s own nav labels — this admin panel is
established as an intentionally non-localized, single-admin-user surface), removed the
static subtitle from `admin/layout.tsx` so it falls through to `HeaderTitle` like the main
dashboard layout does, and reverted `PageIntro`'s h1 back to `sr-only`. Chose this over adding
a `visibleTitle` prop to `PageIntro` because it makes the admin layout consistent with how
every other layout in the app already solves "one shared layout, per-route title" — no new
component API, no risk of the same duplication class recurring elsewhere.

**Salt Substitute Finder matching brand name, not just composition**: found while doing a
general "logical improvements" pass, not something Gemini touched. The feature's whole
purpose (F4 shortcut in Billing) is surfacing a same-molecule alternative when a medicine is
out of stock, but its query matched `generic_name OR name` on the same search term with equal
weight and no visual distinction in the results table — a brand-name substring match (e.g.
"Crocin" surfacing "Crocin Cold & Flu", which adds a decongestant) could present a genuinely
different drug as a vetted substitute, one click from the cart. A result with no
`generic_name` on file at all still appeared as a candidate, composition column just showing
"—". Decided to drop brand-name matching entirely rather than try to keep it with a warning
label — it wasn't finding true generic equivalents anyway (only same-brand-family variants),
so removing it is a strict safety improvement with no real functionality lost. Updated the
search placeholder to match (no longer claims brand-name search is supported). **Deliberately
not attempted in this pass**: strength-aware matching (searching "Paracetamol" still lumps
125mg/500mg/650mg together) — parsing dosage reliably out of free-text `generic_name` is a
bigger, riskier scoping question than this fix, flagged for a dedicated look.

Also: the 43 fabricated Mayur medicine rows from the 2026-08-31 seed-script incident (cleanup
deliberately left commented out for a human to run) were deleted by Suraj directly in the
Supabase SQL editor; verified live afterward (0 remaining, count dropped by exactly 43, no
orphaned batches/sales/purchases).

### 2026-09-02 — Audited a real customer's import sheet against the bulk importer + Add Medicine popup; extended pack-size parsing

Asked to check whether a customer's real Excel sheet (SKM Siddha + Himalaya Nutravedics
products, ~40 rows) would actually import cleanly, and whether the single Add Medicine
popup has the same gaps. Verified against the actual compiled importer code (`tsc`-compiled
`medicine-import-fields.ts`/`validators.ts`, run standalone against representative rows from
the sheet), not by inspection alone. Found and fixed one real gap: the "NxN" pack-size
regex only accepted a literal `x`/`X` separator, so every row using `*` — Himalaya's own
price-list format, e.g. "10*10" — hard-failed the whole row (`packSize` required, non-numeric).
That was roughly 24 of the ~40 rows in this specific sheet. Extended the separator class to
also accept `*` and the Unicode `×` glyph, and added an apostrophe-count-suffix case for
"10'S"/"10's"/"1,000'S" (curly/straight quote, thousands-comma) — the standard Indian pharma
"strip of N" notation, proactively hardened per Suraj's ask to think about what other real
packing formats exist rather than fix only the one observed. All patterns re-verified with a
battery of edge cases through the actual function, including the thousands-comma case which
initially still failed (the new regexes were matching the raw cell text, which breaks `\d+`
at a comma) — first fix matched against the already comma/₹/space-stripped `cleaned` string
instead, which passed every test written at the time, but a follow-up adversarial pass (asked
to "check for mistakes" on this same change) found that swap also silently broadened matching:
`cleaned` strips *all* whitespace, so multi-word garbage like "10 fl oz"/"10 in stock" was now
silently resolving to `10` instead of correctly failing (`cleaned` collapses "fl oz" into one
fake contiguous unit word). Corrected to match against the raw string as originally, widening
only the numeric group itself to tolerate an internal comma (`\d[\d,]*`, stripped before
parsing) — preserves the multi-word rejection while still fixing the comma case. Re-verified
with an adversarial battery specifically targeting this regression, not just the happy path.

Second finding, **not a bug, left as-is**: the sheet has the same product name repeated
across different pack sizes ("SKM Gorochanadi Vati" as both 50 Tab and 100 Tab, twice, with
different prices/batches). Medicine name is uniquely constrained per store at the DB level
(`medicines_store_name_key`, decided and shipped 2026-08-03, see that entry above) — by
design, on both the bulk importer and the single Add Medicine popup, since both share
`medicineSchema` and the same insert path. Only the first same-named row imports; the rest
are correctly flagged "Already in catalog" and skipped entirely (client-side preview excludes
them from the payload, so no stock/price gets silently misattributed to the wrong pack size
either). This is a real trap for this customer's specific sheet, not a code defect — flagged
to Suraj as something to tell the customer: give each pack size its own product name (e.g.
"SKM Gorochanadi Vati 50 Tab" vs "...100 Tab"), which is what distinguishes them as real SKUs
anyway.

Third finding from the same form-vs-importer comparison: the manual Add Medicine form has an
"Outer pack size"/"Outer unit" pair (`secondaryPackSize`/`secondaryUnitLabel`) with no
Excel-import equivalent at all — not a design choice like the stock/batch/cost/expiry fields
(those are deliberately catalog-vs-stock separated, per the form's own "Stock is added via
Purchases" subtitle), just a field genuinely missing from `MEDICINE_IMPORT_FIELDS`. Asked to
proceed, so added both as optional mappable columns. Confirmed no regression on the actual
customer sheet (which has neither column — mapping output identical to before) and confirmed
the alias resolution doesn't let a sheet with *both* "Pack Size" and "Outer Pack Size"
columns cross-assign — the more specific alias scores higher and wins the greedy assignment,
verified by constructing that exact case and checking the resulting `buildRowInput` output.

### 2026-08-17 — Quick Record Payment: nav-level shortcut for Customers & Suppliers

A real store owner's feedback (relayed via Suraj): recording a payment when a customer or
supplier walks up to pay was too slow — nav to the full list page, scroll/search to find
them, then use the existing per-row "Record Payment" button. Decided to add a sidebar
shortcut rather than speed up the list page itself: "Customers"/"Suppliers" now expand into
two sub-options each (the unchanged list page, plus a new "Record Payment" action that opens
a search-then-pay dialog directly, no list-page navigation at all). Chose to extract the
existing payment form into a shared `PaymentFormFields` component reused by both the old
per-row dialogs and the new quick dialogs, rather than duplicate the money-math/warning
logic a third time. Deliberately inherited the existing `canEditInventory` role gate on
Suppliers' row-level "Record Payment" (owner/pharmacist only) onto the new nav shortcut too
— the shortcut must not become a way to bypass a restriction that exists everywhere else in
the app. Planned via `EnterPlanMode` before implementation; live-verified end to end
(including checking the actual database balance changes, not just that dialogs closed) with
a throwaway store covering both an owner and an accountant-role profile. Full details:
brain.md.

### 2026-08-06 — "Is this secure for production, multiple real shops?" — security audit + hardening pass

Suraj asked directly whether the app is ready for production with multiple real shops, security-wise, then explicitly: "i want app to be more safe and not easy hacked by any one." Rather than just answering, audited the actual security posture (DB + app layer) and shipped what could be fixed with zero cost/tradeoff, leaving the rest as an explicit, honest punch list.

**Audited and confirmed already solid** (no code changes needed, but worth recording since it's exactly what a "can this be hacked" question is really asking):
- All 18 tables have `enable row level security` 1:1 with real, scoped policies — not a permissive placeholder set.
- A dedicated `before update` trigger (`private.enforce_profile_update_rules`, migration `20260713125114`) blocks a user from rewriting their own `profiles.role`/`store_id`/`is_active` — checked this specifically because it's the single most dangerous class of hole a multi-tenant SaaS can have (a user granting themselves `platform_admin`), and it's genuinely handled correctly, not just RLS-gated at the surface.
- Every `SECURITY DEFINER` function in the schema — all of them, no exceptions — sets `search_path = ''`, closing the classic Postgres search-path-hijacking privilege-escalation vector.
- No dynamic SQL (`execute format(...)`) anywhere in the migrations — no SQL-injection surface via string-built queries.
- The Supabase service-role key is confined to `src/lib/supabase/admin.ts`, which is marked `import "server-only"` — cannot reach a client bundle.
- `.env`/`.env.local` are gitignored and have never been committed.

**Shipped now, free, no tradeoff:**
- `next.config.ts` gained real security headers: a `Content-Security-Policy` scoped tightly to `'self'` plus the Supabase origin (checked first that fonts are self-hosted via `next/font/google` and there are no other external domains in play, so the policy could be this tight without breaking anything), `X-Frame-Options: DENY` (clickjacking), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, a locked-down `Permissions-Policy`, and HSTS. Verified live rather than just written and hoped: started a dev server, drove it with Playwright, confirmed all six headers actually served, and exercised the login form end-to-end (including watching the real Supabase Auth network call succeed under the new `connect-src`, not just visually render). Caught one real issue this way — React's dev-mode debugging tools call `eval()`, which the initial CSP blocked, throwing a console error on every dev-mode page — fixed by conditioning `'unsafe-eval'` on `NODE_ENV !== "production"` (React's production build doesn't need it; this is Next.js's own documented pattern for exactly this situation, not a guess).
- Password minimum raised from 6 to 8 characters in all three places it was independently enforced (`signup.ts`, `settings.ts`'s change-password action, `admin-stores.ts`'s admin reset-password action) plus the matching i18n strings in all three locales. Confirmed non-breaking: this only affects passwords being newly *set* from now on — existing users with an already-shorter password already stored in Supabase Auth are untouched and can still log in exactly as before.

**Explicitly left open, each a real cost/UX tradeoff rather than a quick fix**, reported honestly rather than glossed over: no application-level rate limiting on login/signup (only Supabase's own coarse built-in GoTrue throttling exists today); signup calls `admin.auth.admin.createUser()` with `email_confirm: true`, so anyone can register with an email address they don't actually own and get a working 14-day trial immediately — no proof-of-ownership step exists; no error/security monitoring (Sentry or equivalent); Supabase is still on the free tier, so there's no point-in-time recovery if an incident (attack or bug) corrupts or deletes data; no automated test suite, meaning a regression could silently reintroduce a bug like the suspension-enforcement one found earlier this week; no professional security review or penetration test has been done before this handles real customers' money. None of these were silently deferred — Suraj was given the full list to decide priority on.

**Process note, for future reference**: while testing, starting a second local `npm run dev` against this same project (another session already had one running) caused Turbopack's persistent build cache to contend between the two processes — the `/signup` route hung mid-compile indefinitely with no error and no log line, for over 4 minutes across three separate request attempts, purely from this conflict. Not a code bug. Identified and stopped only the specific process tree that had been started for this test (traced via `Get-CimInstance Win32_Process` parent/child relationships) rather than guessing at PIDs, leaving the pre-existing dev server untouched.

### 2026-08-05 — Every logged-in user can see their own store's trial/subscription status

Suraj asked that any logged-in user — not just the admin viewing the store from the platform side — be able to see their store's own trial/subscription status: days remaining, days since start. Two surfaces, both reading the same shared `getSubscriptionDisplay()` (`src/lib/subscription-status.ts`) so they can't disagree: a quick-glance block in the profile dropdown (`user-nav.tsx`) and a fuller detail card on the Settings page (`subscription-card.tsx`).

Deliberately did **not** gate the Settings-page card behind `profile.role === "owner"` the way the existing `StoreForm` on that same page is gated — that page's store-editing form is owner-only because it exposes editable business/banking fields, but "what's my store's status" is a read-only fact every staff member (pharmacist, accountant, owner) is entitled to see. Added a second, separate `stores` query in `settings/page.tsx` scoped to any `profile.store_id` rather than merging it into the existing owner-gated fetch, specifically so a future edit to the owner-only form logic can't accidentally re-gate this too.

### 2026-08-05 — Critical: suspending a store from the admin panel didn't actually suspend it

Suraj set "Avadhut Ayureveda"'s subscription status to Suspended in the admin store list and the store owner could still log in and use the app normally. Reported it in strong terms — rightly, since this is a real access-control failure on a product about to charge real customers, not a cosmetic bug.

Verified against the live store before writing any fix (`is_active: true, subscription_status: "suspended"`), which confirmed the root cause immediately: the dashboard's access gate only ever checked `stores.is_active`. `subscription_status` — the field the admin UI actually presents as "the status" — had **zero enforcement behind it**. It was a label. The edit-store dialog compounds this: status (dropdown) and active (checkbox) are two independent form fields, so picking "Suspended" without also remembering to uncheck the separate "Store active status" toggle leaves the store fully reachable — which is exactly what happened.

Fixed the actual defect, not the one symptom:

- **New `src/lib/auth/account-access.ts`** — single shared function, fails **closed**: only `trial` (checked against its own expiry) and `active` grant access; `past_due`, `canceled`, `suspended`, and any value the switch doesn't recognize all block. This is the important inversion from the old logic, which failed *open* by construction — anything not explicitly checked was implicitly allowed, which is precisely the shape of bug that let a real "suspended" store through undetected.
- `dashboard/layout.tsx` now calls this instead of an inline `is_active`-only check. `/account-suspended` now reads a `?reason=` param and shows genuinely different copy for suspended vs. past-due vs. canceled, rather than one generic message doing duty for three distinct states.
- **Found a second, compounding bug while in this file**: `edit-store-dialog.tsx`'s two hidden inputs (`storeId`, `is_active`) had both `value` and `defaultValue` set — React explicitly documents this as undefined behavior for a form field. Fixed both to `value`-only. Made the status `<select>` controlled and added an `onChange` that pre-fills the active checkbox to match what the newly-selected status actually means (still manually overridable, for the rare deliberate exception) — directly closing off the specific human-error path that caused the original bug, since the two controls can no longer silently disagree by default. Added an inline hint under the dropdown stating in plain language whether the currently-selected status grants or blocks access, so a status is never presented without also stating its real consequence next to it.

Verified against real data, not synthetic cases: confirmed the actual affected store now blocks correctly with its exact unmodified database row (no backfill needed — the data was already right, only the enforcement code was missing); tested every `subscription_status` value against both `is_active` states, including the fail-closed unknown-value case; then cross-checked every real store currently in the database to confirm none of the other three regressed.

### 2026-08-05 — "Are we ready to sell this?" — readiness assessment, then built self-serve signup + trial

Suraj asked directly whether the app is ready to sell and what's needed to give it to customers. Answered honestly rather than just diving into code: functionally the product is comprehensive (inventory, GST-correct billing/purchases, credit ledgers, returns, reporting, bulk import for onboarding), but three things were flagged as real gaps — no self-serve signup (only admin-provisioned stores existed), no payment collection, and no Terms/Privacy/Refund pages, plus a correctness-confidence note: this session alone found and fixed several real financial-calculation bugs via manual audits, and there's no automated regression suite, which matters more once strangers are paying real money based on this data.

Suraj confirmed the intent: **broad public launch**, not a small hand-onboarded pilot — which changes the required list substantially (strangers need to discover, sign up, and get help without a human in the loop). Asked two blocking questions before building anything: payment gateway (Razorpay vs. Stripe) and pricing model. Gateway choice deferred by Suraj for later; pricing model confirmed as **free trial → single paid plan** (not a capped free tier) — this specific model was buildable immediately since it needs no payment integration to exist, just a trial-expiry gate.

Built the trial-gated self-serve signup end to end:

- **`stores.trial_ends_at`** (migration `20260805092554`, nullable — null means "not trial-gated," so every existing admin-created store is completely unaffected). Self-serve signups get `subscription_status='trial'` + `trial_ends_at = now() + 14 days`.
- **`/signup`** (`src/lib/actions/signup.ts`) mirrors `createStore`'s create-user → create-store → create-profile → compensating-delete-on-failure pattern, but public (no `platform_admin` check), lets the owner choose their own password instead of admin flow's generated one-time password, and auto-signs them in afterward (via the regular cookie-writing SSR client, not the admin client) so they land straight in a working dashboard rather than being told to now go log in with the password they just typed. Added a honeypot field as a zero-infra bot deterrent — no rate-limiting infrastructure (Redis etc.) exists in this stack yet, so a proper rate limiter is explicitly a follow-up, not part of this pass.
- **Trial/suspension gate** lives in `dashboard/layout.tsx` (the one place every dashboard page already routes through), not in `proxy.ts` — middleware only checks session presence today and adding a DB round-trip per request there is a heavier, riskier change than extending a fetch the layout already makes. Explicitly skipped when a platform admin is impersonating a store for support — a customer's own trial/suspension status must never lock out support access to their account.
- **`proxy.ts`'s public-path list had to be split in two**, not just extended: `/login`+`/signup` should bounce an already-authenticated visitor away (no reason to show a logged-in user the login form), but `/terms`/`/privacy`/`/refund-policy` must NOT — a logged-in customer re-reading the refund policy later shouldn't get redirected to `/`. The original single-list design would have silently broken that.
- **Terms of Service, Privacy Policy, Refund Policy** — drafted with real content grounded in what RxSync actually does (RLS-based tenant isolation, Supabase/Vercel as the processors, no prescription images currently stored, the specific 14-day trial terms) rather than generic boilerplate, but every page carries a visible draft-content warning and bracketed placeholders (`[Company Legal Name]`, `[Registered Address]`) — this is not a substitute for actual legal review, especially for a product handling pharmacy financial and health-adjacent data, and was explicit about that rather than presenting it as launch-ready.

Live-tested: a new self-serve store gets the correct trial fields and `created_by`; the owner's chosen password works immediately (auto-login); signing up twice with the same email fails cleanly instead of crashing; the gate logic was verified against all four real states (active trial, expired trial, converted-to-paid despite a stale `trial_ends_at`, suspended) plus confirming admin-provisioned stores (`trial_ends_at` null) are never gated.

**Explicitly still open before actually promoting the public launch** (documented in brain.md so it isn't lost): real payment gateway integration and plan enforcement (today "contact us" by email is the only path past trial expiry — a deliberate placeholder, not an oversight), upgrading off Supabase's free tier for real backups, error monitoring, real signup rate-limiting beyond the honeypot, and filling in the legal pages' placeholder company details before they're relied upon.

### 2026-08-05 — Admin: extend any store's trial by a period

Immediate follow-up ask after the self-serve trial shipped: "I'm using admin. I should be able to extend any user's free trial. use period." Built `extendTrial(storeId, days)` in `lib/actions/admin.ts`, matching the plain-async-function-plus-`getCurrentProfile(true)`-check pattern the existing quick admin actions (`bulkUpdatePlan`, `bulkUpdateStatus`) already use in this file, rather than the `useActionState` form pattern `admin-stores.ts` uses for the bigger edit-store form — picked whichever convention was already established for this exact kind of one-click admin action.

Two behavioral decisions, both verified live:
1. **Extending an already-expired trial starts counting from today, not from the stale expiry date.** `base = trial_ends_at is in the future ? trial_ends_at : now`, then add the requested days to `base`. Without this, extending a trial that lapsed 30 days ago by 14 days would still leave it 16 days expired — technically "extended" but still completely locked out, which isn't what anyone asking for an extension means.
2. **Extending a trial never touches `is_active`.** It always sets `subscription_status='trial'` (so a converted-to-paid store can be walked back onto a trial if needed, and a store that never had a trial can be granted one), but a store suspended for an unrelated reason — abuse, a support issue, anything other than trial expiry — must not be silently un-suspended as a side effect of a trial extension. These are different admin actions and are kept separate.

New `ExtendTrialDialog` (quick +7/+14/+30/+90-day preset buttons plus a custom-days input) is reachable from both the store list's row-actions dropdown and the store detail Sheet, which now also shows a live "Nd left" / "trial expired" badge next to the subscription status.

**Bug found and fixed while wiring this up, unrelated to the ask itself but directly adjacent**: `edit-store-dialog.tsx`'s `subscription_status` `<select>` (built before `trial_ends_at` existed) only listed `active`/`past_due`/`canceled` as options. A `<select>` whose `defaultValue` doesn't match any listed `<option>` silently displays whichever option is first — so opening the edit dialog for any trial (or suspended, which `bulkUpdateStatus` can also set) store and clicking Save without touching that specific field would have silently converted it to `active` on submit. Added `trial` and `suspended` as real listed options, since both are values this column can actually hold.

### 2026-08-04 — Whole-app audit and hardening pass: found, fixed, self-reviewed, and pushed live

Asked for a full-application review across logical/technical/mathematical issues, then explicitly "do these all one by one." Ran three parallel research agents (Billing/Sales, Purchases/Inventory, Customers/Suppliers/Settings/Admin) rather than one broad sweep, since the domains barely overlap and each needed enough depth to find real issues, not surface-level ones. Combined findings: ~50 concrete items. Scoped out the four "make it smarter" ideas (reorder-by-velocity, expiry value-at-risk, staff performance report, GST filing summary) as a separate future initiative rather than folding new features into a bug-fixing pass — confirmed this scoping call rather than silently deciding it, then proceeded autonomously on everything else since it was all clearly-bounded fixes.

**Shipped** (see brain.md for the itemized list): credit limits on customers with server-side enforcement in `create_sale`; server-side bounds/guards that had previously only existed client-side (discount %, MRP-vs-price, expired-batch sales, prescription enforcement); a quantity-weighted cost blend fixing a real COGS-corrupting bug where a batch touched by two purchase lines only kept the last line's cost; a `CGST`/`SGST` double-rounding fix in both `create_sale` and the purchase RPCs; a new `update_purchase_metadata` RPC so a purchase's invoice number/date/supplier can be fixed without the existing `update_purchase`'s "always reverse stock first" behavior blocking the edit once any of that purchase's stock has sold; plus a long tail of smaller fixes (CSV injection/quoting, duplicate customer/supplier detection, supplier-delete-with-ledger-history guard, admin bulk-action confirmation + error handling, three real missing i18n keys, full localization of Settings' previously-English-only Invoice Branding section, accessibility label pairing on the purchase form, margin-warning parity between Stock Adjustment and New Purchase).

**Self-review caught 12 more real issues before any of it shipped** — deliberately ran `tsc`, a JSON-validity check, a custom script cross-checking every `t("key")` call in the codebase against the actual message catalogs, and a full line-by-line trace through both new SQL migrations, rather than trusting a large batch of hand-written changes on the strength of "it looked right while writing it." Found: a self-inflicted duplicate `alter table` statement that would have failed the migration outright; two real security/data-integrity gaps in the RPCs I'd just written (`create_sale`/the purchase RPCs never verified `p_customer_id`/`p_supplier_id` belonged to `p_store_id` — since these are `SECURITY DEFINER`, bypassing RLS, this let any authenticated caller corrupt another store's balance, and it also silently no-op'd the new credit-limit check for a mismatched customer); a new division-by-zero-adjacent failure mode introduced by the cost-blend fix itself; a missing `SelectValue` formatter in a new dialog (a documented gotcha in this exact codebase, violated in my own new code); an MRP fallback regression; and a stale-cache gap in the new metadata-edit action. All fixed. This is the pattern to repeat for any future large hand-written-SQL batch: don't stop at "it compiles," trace the actual logic against the stated intent before calling it done.

**Pushed live**: `20260803150000_batch_cost_reflects_purchase_discount.sql`, `20260803160000_harden_create_sale.sql`, `20260803170000_harden_purchase_rpcs.sql` — via `npx supabase db push`, with explicit user confirmation first (this project's standing rule is migrations are surfaced for approval, never auto-pushed).

**Live bugs found and fixed in the same session, reported by the user while testing**: (1) `/dashboard/customers/[id]` was 404ing — traced to the customer query selecting `credit_limit`, a column that only existed in the migration file, not yet the live database (a `42703` Postgrest error resolving to `notFound()`). This is exactly why the migrations above got pushed same-session rather than staying deferred — shipping app code against an unpushed migration doesn't "wait safely," it actively breaks production the moment a user hits that code path. (2) The Gross Profit breakdown modal appeared visually squeezed/cut off — traced to a bare `max-w-4xl` losing a Tailwind cascade conflict against the shared `DialogContent` component's default `sm:max-w-sm` (`tailwind-merge` doesn't dedupe unprefixed vs. `sm:`-prefixed utilities as the same conflict group, so both rules ship and the browser's cascade order decides — the `sm:` one wins at normal desktop widths). Checked all 16 dialogs in the app for the same mismatch before fixing — this was the only one; the user's "check all popups" ask was answered with an actual grep, not an assumption.

**Deliberately deferred, not silently dropped**: a background agent was dispatched to close the *read* side of the platform-admin impersonation gap found during the audit (`/dashboard/customers`, `/suppliers`, and most other dashboard pages rely purely on RLS with no explicit `store_id` filter; the `*_platform_admin_all` bypass policies have no store condition, so an impersonating admin sees every store's rows mixed together) across roughly 14 pages. It was interrupted mid-run when the underlying process exited and left no changes in the working tree. Rather than re-dispatch it under the time pressure of several live bugs needing attention in the same session, it's logged as an explicit open item in brain.md. The more severe *write*-side half of the same class of bug (RPCs never checking customer/supplier store-ownership) is already fixed and live from this session's work above.

### 2026-08-03 — Added a WhatsApp share button wherever a report/detail is naturally shareable

Asked for a WhatsApp icon on reports/details that builds a formatted message and redirects to a chat (entering a number when there isn't an obvious owner for the message), and floated PDF as a "better format" option. Went looking for prior art first rather than inventing a pattern from scratch: `customers/[id]/page.tsx` already had a working balance-reminder button building a `wa.me` link inline (strip non-digits, prepend `91` for a bare 10-digit number, `encodeURIComponent` the message). Extracted that into shared, reusable pieces — `lib/whatsapp.ts` for the URL-building, `components/whatsapp-share-button.tsx` for a consistent button+dialog UI (phone field pre-filled when a phone is known, editable message, "Send via WhatsApp" opens the link in a new tab) — rather than copy-pasting the inline version to every new spot, and migrated the original Customer reminder onto the shared component too so there's one implementation instead of two.

Wired into: Daily Collection (share the day's summary, plus a share icon per customer/supplier row), Gross Profit (share the period total, plus a share button inside the existing per-period breakdown modal), Outstanding (share icon per row for both customers and suppliers — needed adding `phone` to that page's query, which hadn't been selected before), Customer detail (migrated reminder + new per-bill share next to Print), Supplier detail (brand new — this page had **no** WhatsApp capability at all before, an asymmetry with the Customer page that the audit surfaced).

**Explicitly did not attempt PDF-attachment sharing**, and said so rather than quietly shipping a text-only version and calling it done: WhatsApp's `wa.me` click-to-chat only supports pre-filled text, never a file attachment — there is no client-side trick around this, it's a platform boundary. Actually sending a document automatically needs the WhatsApp Business Cloud API, which means Meta Business verification, a dedicated registered sender number, and per-message cost — a different category of infrastructure than a button on a report page, not something to slip in as a side effect of this request. If a document is still wanted, the realistic path is generating a PDF (this project has no PDF library yet — GST invoice PDF export is already a separate, older deferred item) and letting the user download-then-manually-attach it themselves, not a one-click automated send.

### 2026-08-03 — Audited every report page for static vs. clickable values, shipped the "quick wins" round

Asked to check the whole project's report pages and make static amounts "dynamic" — click an amount, see where it came from or jump to the relevant place — and to report back on what else could be done before just building blindly. Ran a fresh, full audit (not from memory — files in this area had been edited outside my own tool calls multiple times this session, so a stale read would have missed things) across Reports, Gross Profit, Outstanding, Ledger, Daily Collection, and the Dashboard.

Key finding: this wasn't starting from zero. Gross Profit already has a real per-period drill-down modal (click a day/month/year row → itemized sales/profit for that period) — built earlier this session. Everything else audited (roughly 25 distinct spots: every MetricCard on every page, most table "Amount"/"Revenue"/"Quantity" columns) was static.

Rather than build all ~25 in one pass, presented the findings as tiers (quick wins reusing existing patterns / + new breakdown modals / full sweep including a per-medicine destination) and asked which to start with. Chose "quick wins first." Implemented (see brain.md for the itemized list): linked Outstanding's amount column, added customer/supplier links to Ledger (which had none at all), same for Daily Collection, wired all 4 Dashboard stat cards + Recent Sales to their respective pages, and added a `?tab=` URL param to the Reports page so the Dashboard's Low Stock/Expiring cards can deep-link to the right tab instead of just the page.

Caught a real latent bug while adding the tab param: the date-range `handleRangeChange`/`applyCustomDates` handlers on Reports, Gross Profit, and Daily Collection all built a **fresh** `URLSearchParams()` on every change instead of starting from the current URL — so changing the date range would have silently dropped the new `tab` param (and, unnoticed until now, would already drop anything else a future feature added to the URL). Fixed all three to start from `new URLSearchParams(searchParams.toString())`.

Explicitly deferred (proposed, not built, pending a decision on scope): extending the existing Gross Profit modal pattern to its own top total card and to its Product/Company/Area breakdown table; similar breakdown modals for the Reports page's Daily Sales/Breakdown tabs; a per-medicine drill-down destination, which doesn't exist yet in any form usable from a report (Inventory's `BatchesDialog` is the closest thing, but reports currently key products by name/company string, not `medicine_id`, so it isn't wireable without a small data-shape change first).

### 2026-08-03 — Purchase-line discount wasn't reaching the batch's cost basis, so it never showed up as profit

User was editing a purchase (a 10% Dis % on each line, screenshot showed Unit cost ₹960 → line total ₹4,320 for qty 5, which is `5 × 960 × 0.9` — the discount clearly reduces the invoice) and asked why that 10% doesn't turn into extra profit when the stock is sold. Traced it: `create_purchase`/`update_purchase` use `unit_cost * (1 - discount_percent/100)` for the purchase's own subtotal/CGST/SGST/total math, but the **batch's stored `purchase_price`** — the only thing Gross Profit reads as COGS — was set to the raw, pre-discount `unit_cost` in both RPCs, every version, since the very first purchases migration. The discount was real money the store saved, correctly reflected in what they owed the supplier, but silently discarded the moment it needed to flow into a sale's margin.

Fixed in `20260803150000_batch_cost_reflects_purchase_discount.sql`: both RPCs now store `unit_cost * (1 - discount_percent/100)` as `purchase_price`. Reproduced the full previous function bodies verbatim except that one change in each (two call sites per function — new-batch insert and existing-batch restock-update) — brain.md already flags `CREATE OR REPLACE` on these two functions as a spot where past migrations have accidentally dropped unrelated logic, so diffed line-by-line against the current live version (`20260721104348`) rather than hand-writing from memory.

**Deliberately left `scheme_percent` ("Sch %") alone.** It's captured on `purchase_items` for record-keeping but was never part of the invoice's own money math either — this system already represents free-goods schemes via a separate `free_quantity` field — so folding it into the cost reduction here would invent a discount that was never actually paid-for. Only `discount_percent`, the field actually referenced in `v_line_total_inclusive`/`v_line_taxable_value`, feeds the fix.

**Also backfilled existing data**, not just future purchases: a `with latest_item as (select distinct on (batch_id) ...)` pass recomputes `purchase_price` for every batch that has at least one `purchase_items` row, picking each batch's most recent contributing line (by purchase_date, then purchase id, then item id) to match the RPCs' existing "last restock's price wins" semantics — the same approximation Gross Profit's own UI already discloses. Batches from opening-stock import or manual stock adjustments (no `purchase_items` row at all) are untouched, since they were never subject to this bug — their cost comes from a direct Purchase Rate entry, not `unit_cost`/`discount_percent`.

No downstream code change needed — Gross Profit already divides `purchase_price` by `(1 + gst_percent/100)` to strip GST (the 2026-08-03 earlier fix); multiplication commutes, so a now-discounted `purchase_price` flows through correctly without touching `gross-profit/page.tsx` or `reports/page.tsx`.

**Not yet applied live** — per this project's standing rule, migrations reach the live DB via `npx supabase db push`, which auto-mode doesn't run itself; surfaced to Suraj to run rather than attempting it.

### 2026-08-03 — Extended the importer with batch no./expiry/pack size fields; fixed a dialog overflow

Suraj asked to add batch number and HSN fields (HSN was already mappable — confirmed, no action needed) and to think through what else the importer needs. Added three more mappable fields:

- **`packSize`** — a real gap, not just a nice-to-have: `medicines.pack_size` was hardcoded to `1` for every single import regardless of what the file contained, even though the sample file's `deal` column (e.g. "10") is exactly this value (sale pack breakup, tablets/strip). Switched to the same defaultValue-fallback mechanism already used for `gstPercent`/`unitLabel` rather than a separate hardcoded path — one less special case.
- **`batchNo`/`expiryDate`** — per-row overrides for the opening-stock batch introduced earlier the same day. Until now every batch from one import shared the exact same auto-generated batch number and the one shared expiry date; if a user's file *does* carry real per-row batch/expiry data (this sample doesn't, but the design brief was explicitly "generic, not hardcoded to one file"), there was no way to use it. Both fall back to the shared values when unmapped or blank/unparseable for a specific row — never a hard requirement, never a crash.
- **Date parsing** (`normalizeDateValue`): handles ISO (`YYYY-MM-DD`, the shape native Excel date cells already arrive in via the file parser) and free-text `DD/MM/YYYY`/`DD-MM-YYYY`, read **day-first** — the correct default for the Indian market this app targets, since day/month order is inherently ambiguous without locale info whenever both parts are ≤12. Anything unparseable becomes "no value" (triggers the fallback) rather than a raw string reaching Postgres's `date` column and failing that row's stock creation unnecessarily.

Verified: unit tests for the date parser (ISO, DD/MM/YYYY, invalid calendar dates like Feb 30, garbage text — all handled without throwing) and the column-matcher against both the real sample headers and a richer header set with explicit Batch No/Expiry Date/Pack Size columns; live-tested end to end against a throwaway store confirming a per-row batch/expiry value is used when present and the shared fallback is used when not, and that `packSize` lands correctly on the catalog row.

Separately, while working on this, Suraj flagged the Gross Profit Breakdown dialog (built in an earlier external session) rendering with content overflowing off-screen. Root cause: its 7-column sales-items `<Table>` wasn't wrapped in its own `overflow-x-auto` container, so the table forced the *entire dialog* — including the header and description — into one shared horizontal scroll region. Wrapped just the table, matching the pattern already used everywhere else in this session for wide tables inside dialogs; swept every other dialog in the recently-added standalone report pages for the same missing-wrapper pattern and found none.

### 2026-08-03 — Added the Daily Collection report

Asked for a new report showing "what customer today handled" with full details, plus visibility into what's been paid to suppliers — viewable on the page first, downloadable after, with a custom date filter. Two design calls made without going back to ask:

1. **New top-level page, not another tab in `reports-client.tsx`.** An earlier external refactor this same day already split Gross Profit/Outstanding/Ledger out of the Reports tabs into their own routes; `reports-client.tsx` was already carrying 8 tabs. Followed that precedent rather than adding a 9th tab to an already-crowded page. New route `/dashboard/daily-collection`, added to the sidebar nav between Reports and Gross Profit.
2. **"What customer today handled" means two different money events, not one.** A sale on `payment_mode='credit'` is money *owed*, not money *collected* — conflating it with cash/UPI/card sales into one "collected" figure would overstate real cash-in-hand. So the Customer Collections tab merges `sales` (in range) with `customer_credit_transactions` filtered to `type='payment'` (actual udhaar repayments) into one time-sorted activity feed, but the summary cards keep "Total Collected" (cash+UPI+card+repayments) and "Credit/Udhaar Given" (credit sales, still owed) as separate numbers rather than netting them into one misleading total.

Defaults to **today** (`validDays=1`) rather than the 7-day default every other report uses, since "daily" was the explicit framing — same custom from/to filter pattern as Gross Profit/Reports for when a longer look-back is needed. Supplier Payments tab reads `supplier_payable_transactions` filtered to `type='payment'`. Both ledger tables store payment amounts as a negative delta against the running balance (confirmed by reading `recordCustomerPayment`/`recordSupplierPayment` in `actions/customers.ts`/`suppliers.ts`) — displayed via `Math.abs()`, matching the existing Ledger page's convention. No schema change — pure reads over existing tables. Reproduced `npm run build` (not just `tsc --noEmit`) per the lesson from the same-day external-refactor break, since i18n keys aren't type-checked — confirmed the route builds and the three `Nav.dailyCollection` translations (en/hi/mr) all resolve.

### 2026-08-03 — Self-audit of the opening-stock work found 3 more real gaps

Asked to check for mistakes in the just-shipped opening-stock import + Purchase Rate field. Found and fixed:

1. **`adjustStockSchema`'s `mrp`/`purchasePrice` had no upper bound** — the exact same overflow class already fixed in `medicineSchema` earlier the same day, just missed here since the Purchase Rate field (which exposes `purchasePrice` to arbitrary user input for the first time) was added *after* that fix. Added `.max(99999999.99)` to both, matching `medicine_batches`' `numeric(10,2)` columns. Lower severity than the bulk-import case (a single `adjustStock()` call, not a batch — an overflow here fails one save, not a thousand-row import) but worth closing for consistency.
2. **The margin-% hint's wording contradicted its own math.** The calculation is `(mrp − cost) / mrp × 100` (margin, as a % of MRP) but the label said "over purchase rate" (en) / "खरीद दर से...अधिक" (hi) — phrasing that describes a *markup* (% above cost), a different and larger number. Fixed the copy in all three locales to "Margin: {percent}% of MRP" without touching the (correct) math.
3. **Opening-stock batches could silently get MRP = 0.** If a user maps `openingStock` without also mapping `sellingPrice`/MRP, `bulkImportMedicines` already defaults the batch's `mrp` to the medicine's `sellingPrice`, which defaults to 0 when unmapped — no code bug, but a real silent-data-quality trap with no warning anywhere. Added a preview-step warning (`importStockNoMrpWarning`) shown whenever stock rows exist without a mapped selling price.

Verified: confirmed the new `medicineSchema` field caps from the earlier adversarial pass haven't retroactively broken editing any of the store's 327 existing medicines (queried live — zero violations of any new length/range bound). `tsc`/`eslint` clean.

### 2026-08-03 — Opening-stock import + fixed a real-world compile/i18n break from an external refactor

Suraj shared his actual `stock.xls` (the file the importer was designed around) and reported that its `stock` values weren't landing on the imported medicines. Correct per the earlier catalog-only decision, but seeing the real file made the practical cost obvious: 600+ rows, no per-row expiry date to import against, entering stock one-by-one through the UI isn't realistic for a migration this size. Asked how he wanted it handled; chose **one shared expiry date applied to every imported opening-stock batch**, corrected later per-item as stock is physically checked/reordered.

Implementation: `stock`/`cost` became mappable import fields (`openingStock`/`openingStockCost`, aliases include `stock`/`quantity`/`qty` and `cost`/`purchase cost` — confirmed against the real file that its `cost` column reconciles exactly with `value = stock × cost`, so it's the right source for batch `purchase_price`, not the more ambiguous `pur_rate`). If `openingStock` gets mapped, the Map step requires one expiry date before continuing. Rows with 0/blank/negative stock (the real file has several negative-stock rows — a legacy data-quality artifact) still import the medicine, just with no batch created — reported separately in the summary so counts aren't a mystery. Batches are created via the **existing `adjust_stock` RPC** (`reason='opening_stock'`), not a raw table insert — reuses its authorization, its `for update` batch-locking, and gets a `stock_adjustments` audit row for free, exactly the same mechanism `StockAdjustmentDialog`'s "Add stock → New batch" flow already used. Medicine IDs are correlated back to import rows **by exact name** post-insert (not by trusting `INSERT...RETURNING` row order) — safe because of the `medicines_store_name_key` uniqueness added earlier the same day; a wrong correlation here would silently put the wrong quantity on the wrong medicine, unacceptable for an inventory system. Live-tested against a throwaway store: positive-stock+cost row got a correctly-priced batch, positive-stock-no-cost row got a batch with purchase_price=0, zero and negative-stock rows correctly got no batch at all, `stock_adjustments` audit trail matched.

Separately, Suraj pointed out `StockAdjustmentDialog`'s new-batch fields never included Purchase Rate — `purchasePrice` was hardcoded to `0` in every `adjustStock()` call, meaning any opening stock entered through that dialog (not just via import) had zero recorded cost, corrupting Gross Profit the same way. Added the field (optional, defaults to 0, matching how MRP already worked) plus a live margin % hint.

**Also fixed, found while working on the above**: an external refactor (commit `67dd5ce`, done outside this session — split the Reports page into standalone `/dashboard/gross-profit`, `/outstanding`, `/ledger` routes) had shipped three real breaks the user hit live: a `MetricCard` import pointing at the wrong module, a `returnRows` variable referenced but never restored after the tab split, and three missing `Nav.*` translation keys for the new routes (i18n keys aren't caught by `tsc` at all). Reproduced the actual Vercel build failure locally (`npm run build`, not just `tsc --noEmit`) to confirm the fix, and did a full `t("key")`-vs-message-JSON coverage sweep across every touched file rather than fixing errors one at a time as they surfaced. Lesson now in brain.md: always reproduce the real build after a large external change, since compile-clean isn't the same as build-clean or i18n-complete.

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
- ~~Sale numbering is a simple per-store per-day count (race-condition tradeoff)~~ Resolved 2026-11-24: `private.next_daily_doc_number` (advisory lock per store, see Decision Log).
