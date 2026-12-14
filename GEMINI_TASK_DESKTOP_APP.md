# Task for Gemini — RxSync Windows desktop app (Electron), with offline counter billing

You are building the **RxSync Windows desktop app** inside this repo. RxSync is a
multi-store pharmacy SaaS for Indian medical store owners (many use Marathi/Hindi). The web
app already exists and is live on Vercel. Your job is a Windows `.exe` that:

1. Works exactly like the website when the internet is on.
2. Keeps the **counter (billing) running when the internet drops**, and sends those bills
   to the online database automatically when the internet comes back.
3. Is offered to every user through a **"Get the Windows app"** item in the website header.

Windows only for now (no Mac/Linux builds). Read this whole file before writing code.
Claude will review your work after each phase, so stop at the end of each phase (section 9).

---

## 0. Ground rules (non-negotiable)

1. **Read `brain.md` in full first** (current map of the stack, conventions, files). Read
   `AGENTS.md` before touching any Next.js API: this is **Next.js 16.2**, middleware is
   `src/proxy.ts`, and APIs differ from what you remember.
2. **No database changes on production.** You may *write* migration files in
   `supabase/migrations/` (name `YYYYMMDDHHMMSS_name.sql`, additive only, RLS on every new
   table, `store_id default private.current_store_id()`), but **never apply them** and
   never run SQL against the live project. List them as "NOT applied" in `brain.md`.
3. **Never `git push`, never deploy, never publish a GitHub Release.** Commit locally in
   small commits only when a phase is green (section 8). The owner pushes.
4. **The repo is PUBLIC.** Nothing secret goes into `desktop/` or the `.exe`: no service-role
   key, no Gemini/AI key, no Supabase secret. The app only ever talks to the website's own
   API routes using the signed-in user's session. Never open or print `.env*` files.
5. **Never bypass the billing gate** (subscription / trial-ended / suspended checks) or the
   single-session gate. Offline mode must respect them too (section 6.6).
6. **Commit only your own hunks.** Other tools edit this repo at the same time. Check
   `git diff` before every commit; don't reformat unrelated files.
7. **Don't break the website build.** `desktop/` must be invisible to Next.js, Vercel, the
   root `tsc` and the root `eslint` (section 2.2).
8. **i18n:** every visible string goes into `messages/en.json`, `messages/hi.json`,
   `messages/mr.json` under the **same key paths** (new namespace `Desktop`). These files
   have mixed line endings: insert keys with targeted edits or a small node script, never
   re-serialize a whole file with `JSON.stringify`.
9. **Plain words in UI.** The user is a shop owner, not a developer. Say "No internet —
   bills are saved on this computer", "Sending 3 bills…", "All bills sent". Never "sync
   queue", "IPC", "SQLite", "Electron", "token", "offline-first".
10. **Money and stock rules are the database's.** Read the "Sales" and "Store day"
    sections of `brain.md` before writing any offline billing code. If something here
    conflicts with `brain.md`, `brain.md` wins: stop and note it.

---

## 1. The design (read this before arguing with it)

### 1.1 Online = the real website inside the window
When online, the main window simply loads the live site (`https://<production domain>`,
taken from a build-time constant `RXSYNC_URL`, default the production URL, overridable
with an env var for testing against a Vercel preview). **Do not bundle or copy the Next.js
app into Electron.** The site uses server actions, `src/proxy.ts`, cookies and server
rendering; it cannot run from files. Loading it live also means the desktop app is always
up to date with the website without reinstalling.

### 1.2 Offline = a small local "Offline Counter" page shipped inside the app
When the internet is down, the window switches to a local page (React + Vite, inside
`desktop/`) that can:

- search medicines and see stock / MRP / expiry (from a local copy of the store's data),
- make a counter bill (cash/UPI/card, customer optional), print it,
- show "Bills waiting to send: N".

Everything else (purchases, reports, accounts, settings, team, admin) shows
"Needs internet" in the offline page. **Do not try to make the whole website work offline.**

### 1.3 Sync = one-way, bills only
- **Down (server → computer):** while online, every few minutes and on sign-in, download a
  *snapshot* of what the counter needs (section 6.1) into a local SQLite file.
- **Up (computer → server):** each offline bill is stored locally with a unique id
  (`crypto.randomUUID()`), then sent to a new server API when online. The server re-checks
  it and saves it. Sending twice must never create two bills (idempotent).
- The local copy is never "merged" back. The server is always the source of truth; after a
  successful send, the snapshot is refreshed.

### 1.4 Honest limits (put these in the README for the owner)
- Two computers billing offline at the same time can both sell the last strip. The server
  **never drops** a bill that was already handed to a customer: it saves it and flags
  "stock went short" for the owner to fix (section 6.4).
- Offline bills use their **own invoice number series** per computer (section 6.3).
- Offline mode works for at most **72 hours** since the last successful online check, then
  it locks billing until the internet returns (stops someone billing for weeks on an
  expired plan or a removed staff account).

---

## 2. Folder layout and tooling

### 2.1 Layout (all new code lives here)
```
desktop/
  package.json            own dependencies, own lockfile; NOT a workspace of the root
  forge.config.ts         Electron Forge config (makers, fuses, signing hooks)
  tsconfig.json
  vite.main.config.ts  vite.preload.config.ts  vite.renderer.config.ts
  src/
    main/                 main process (Node): window, menu, deep links, updater, IPC handlers
      index.ts
      window.ts           create window, navigation/permission locks
      auth.ts             system-browser Google sign-in + deep link
      net-status.ts       online/offline detection
      db.ts               SQLite (better-sqlite3) open/migrate
      snapshot.ts         download snapshot
      outbox.ts           store + send offline bills
      print.ts            receipt printing
      updater.ts          auto-update
      ipc.ts              every ipcMain.handle lives here, with sender checks
    preload/
      index.ts            contextBridge: the ONLY bridge to the page
    renderer/             the Offline Counter (React + Vite + TS)
      index.html  main.tsx  ...
    shared/               pure TS used by main + renderer (pricing, FEFO, types)
  test/                   node tests for shared/ (pricing, FEFO, numbering, outbox)
  README.md               how to run, build, release, sign; the honest limits from 1.4
```

### 2.2 Keep the website build clean
- Root `tsconfig.json` `"exclude"`: add `"desktop"`.
- Root `eslint.config.mjs` `globalIgnores`: add `"desktop/**"`.
- Add a root `.vercelignore` entry `desktop` (create the file if missing; check first).
- Root `.gitignore`: `desktop/node_modules/`, `desktop/out/`, `desktop/.vite/`.
- Verify: root `npx tsc --noEmit -p .`, `npx eslint --quiet src scripts` and
  `npx next build` behave exactly as before.

### 2.3 Versions and tools (checked against electronjs.org on 2026-12-10)
- **Electron 45** (latest stable 45.7.0: Chromium 156, Node 24.23). Pin `^45.7.0`. The
  three latest stable majors are supported; plan to bump every ~8 weeks.
- **Electron Forge** (the officially recommended tool) with the **Vite + TypeScript**
  template: `npx create-electron-app@latest desktop --template=vite-typescript`, then
  adapt. Do not use electron-builder (community tool; we want Forge's built-in Squirrel +
  updater path).
- Windows maker: **`@electron-forge/maker-squirrel`** (Squirrel.Windows installer: one-click
  install to the user's profile, no admin rights, works with Electron's `autoUpdater`).
- Local DB: **`better-sqlite3`**, used **only in the main process** (sandboxed renderers
  cannot load native modules). Forge rebuilds native modules for Electron's Node ABI on
  package; for plain `npm install` add `@electron/rebuild` and a `postinstall` running
  `electron-rebuild -f -w better-sqlite3`. Mark it external in the Vite main config and use
  Forge's `AutoUnpackNativesPlugin` so the `.node` file sits outside the asar.
- `@electron/fuses` via `@electron-forge/plugin-fuses`: `RunAsNode: false`,
  `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`,
  `EnableCookieEncryption: true`, `OnlyLoadAppFromAsar: true`,
  `EnableEmbeddedAsarIntegrityValidation: true`.

---

## 3. Security (Electron's own checklist, applied to RxSync)

The window shows a **remote website**. Treat it as untrusted content. All 20 items of
https://www.electronjs.org/docs/latest/tutorial/security apply; these are the ones you
must visibly implement (a reviewer will grep for each):

1. `webPreferences`: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`,
   `webSecurity: true`, no `allowRunningInsecureContent`, no `experimentalFeatures`, no
   `enableBlinkFeatures`, no `<webview>`. Call `app.enableSandbox()` before `ready`.
2. **Persistent, named session**: `session.fromPartition('persist:rxsync')` for the window,
   so cookies (the Supabase login) survive restarts.
3. **Permission handler**: `ses.setPermissionRequestHandler` + `setPermissionCheckHandler`
   that **deny everything** except, for our own origin only: `clipboard-sanitized-write`,
   `notifications`, `media` (camera — the site's Scan Bill and barcode features use it).
   Electron approves all permissions by default if you don't do this.
4. **Navigation lock**: on `will-navigate` and `will-redirect`, parse with `new URL()` and
   compare **`origin`** (never `startsWith`) to the allowlist: our site origin, and the
   app's own `app://` origin. Anything else → `preventDefault()` and, if it is `https:`,
   open it in the system browser with `shell.openExternal` (only `https:` and `mailto:`,
   `tel:`, `upi:`/`whatsapp:` if the site uses them — check the site's links).
5. **New windows**: `setWindowOpenHandler` returns `{ action: 'deny' }` for everything;
   `https:` URLs go to `shell.openExternal`. Exception: printable pages the site opens in a
   new tab (invoice/receipt print views on our own origin) — allow those as a child window
   with the same locked `webPreferences`. Check how the site opens print views first.
6. **Custom protocol, not `file://`**, for the offline page: register a privileged scheme
   `app` (`protocol.registerSchemesAsPrivileged` + `protocol.handle`) that serves only files
   from the packaged renderer folder, and rejects path traversal.
7. **CSP** on the offline page (meta tag + `protocol.handle` response header):
   `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'`.
   The offline page never makes network calls itself; only main does.
8. **IPC**: only `ipcRenderer.invoke` ↔ `ipcMain.handle`. **Every** handler checks
   `event.senderFrame.origin` against the allowlist and validates its arguments (zod or
   hand checks). Never expose `ipcRenderer` itself, `require`, `fs`, `shell` or any generic
   "send(channel, …)" through `contextBridge`. One named function per action.
9. Events from main to the page (`webContents.send`) are wrapped in the preload so the
   page's callback gets only the payload, never the `event`.
10. `shell.openExternal` only for URLs that passed `new URL()` and the scheme allowlist.

### 3.1 What the website may call (preload API)
Expose `window.rxDesktop` with **only**:
```ts
{
  isDesktop: true,
  version: string,                          // app version
  getStatus(): Promise<{ online: boolean; pendingBills: number; lastSnapshotAt: string | null }>,
  onStatus(cb: (s) => void): () => void,     // unsubscribe fn
  signInWithGoogle(): Promise<void>,         // section 4
  printReceipt(html: string, opts: { printer?: string; silent?: boolean }): Promise<void>,
  listPrinters(): Promise<{ name: string; isDefault: boolean }[]>,
}
```
The offline page gets the same bridge plus the offline-only calls
(`searchMedicines`, `saveOfflineBill`, `listPendingBills`, …), and main must refuse those
calls unless the sender origin is `app://`.

---

## 4. Signing in

- **Email + password** (the main login on `/login`) works inside the window as-is. Nothing
  to build.
- **Google sign-in does NOT work inside Electron.** The site uses Firebase
  `signInWithPopup`; Google blocks sign-in from embedded browsers. Build the standard
  "sign in with the system browser" flow:
  1. On the website, when `window.rxDesktop?.isDesktop` is true, the Google button calls
     `window.rxDesktop.signInWithGoogle()` instead of the popup.
  2. Main opens the system browser at `https://<site>/desktop/sign-in?state=<random>` (new
     page). That page does the normal Firebase Google sign-in in the real browser, then
     calls a new server route that creates a **one-time desktop code** (random 32 bytes,
     stored **hashed** with the user id and `state`, expires in **2 minutes**, single use;
     new table, migration written but NOT applied), and redirects to
     `rxsync://auth?code=<code>&state=<state>`.
  3. The app registers the `rxsync` scheme with `app.setAsDefaultProtocolClient('rxsync')`,
     holds `app.requestSingleInstanceLock()` (quit if it fails), and reads the link from the
     `second-instance` event's `commandLine` (last arg) or `process.argv` on cold start.
  4. Main checks `state`, then loads `https://<site>/desktop/complete?code=<code>` in the
     window. That server route consumes the code and sets the normal Supabase session
     cookies (do it the same way the existing Google bridge creates a session — find it in
     `src/lib/firebase/` and the auth actions; reuse, don't invent a second login system).
  5. Show "Signing you in…" in the window while waiting; a "Cancel" button.
- **Single-session gate**: the desktop app is a session like any other. Signing in on the
  desktop will end the session on other devices exactly as the website does today
  (`/session-conflict`). Do not weaken this. Mention it in the README.
- Do not store passwords or tokens yourself. The Supabase session lives in the persistent
  session's cookies (`EnableCookieEncryption` fuse on). If you ever need to keep a secret
  on disk, use `safeStorage.encryptStringAsync` / `decryptStringAsync` (the sync versions
  are deprecated and removed in Electron 46).

---

## 5. Online / offline detection

- Main: `net.isOnline()` is only a hint (`false` is reliable, `true` isn't). Real check:
  every 20 s, and on `powerMonitor` `resume`, do
  `ses.fetch('https://<site>/api/desktop/ping', { cache: 'no-store' })` with a 5 s timeout.
  New route returns `{ ok, serverTime, signedIn, storeId, role, canBill }`. Two failures in
  a row = offline; one success = online.
- Going **offline** while on the website: show a slim banner in the site page (injected by
  the preload only when `isDesktop`, i18n via the site's own messages) "No internet. Open
  Offline Counter" + button. Do **not** yank the user off a half-filled form automatically.
  If the page itself fails to load (`did-fail-load`), go straight to the Offline Counter.
- Going **online**: send pending bills first (section 6.5), refresh the snapshot, then
  show "Back online — 3 bills sent" and a button to return to the website.

---

## 6. Offline billing — the hard part. Get this exactly right.

Before writing any of this, read in `supabase/migrations/` the **latest** definition of
`public.create_sale` (grep `create or replace function public.create_sale`, take the newest
file) and of `private.next_daily_doc_number`. Your offline pricing must match it line by
line. Write down in `desktop/README.md` which migration file you matched against.

### 6.1 Snapshot (server → computer)
New route `GET /api/desktop/snapshot` (signed-in users with billing permission, own store
only, RLS client — never service role). Returns:
- store: name, address, GSTIN, phone, invoice header/footer settings, UPI id (what the
  printed receipt needs), state code;
- medicines that can be sold: id, name, generic, unit_label, secondary pack info,
  selling_price, gst_percent, hsn, schedule (H/H1/X flags if the counter uses them);
- batches with stock > 0 and not expired by the **India date**: id, medicine_id,
  batch_no, expiry, mrp, quantity;
- customers (id, name, phone) — last 2,000 active is enough;
- the user's role/permissions and the account status (trial/active/suspended) with
  `checkedAt` = server time;
- `snapshotAt`.
Paged/streamed so a big store (20k batches) works. Store into SQLite in one transaction
(replace the tables). Show "Data on this computer updated 10:42" in the offline page.

### 6.2 Making the bill (on the computer)
Put the rules in `desktop/src/shared/` as **pure functions with tests**:
- Price per line = medicine `selling_price` **capped at the batch MRP** (same as the
  counter's `capAtMrp`). The cashier may change the rate for this bill only: it must be
  > 0 and ≤ MRP (staff role: cannot go below cost if the snapshot has that rule; otherwise
  keep the same rule the website counter enforces — check `billing-client`).
- Batches picked **FEFO** (earliest expiry first), never an expired batch (India day:
  compute with the same logic as `todayKeyIST()` in `src/lib/date-utils.ts`).
- Prices are **GST-inclusive**; taxable/CGST/SGST back-calculated per line from
  `gst_percent`, same rounding as the server.
- Free quantity: deducts stock, no revenue.
- Local stock in SQLite is reduced immediately so the next offline bill sees it.
- Cannot sell more than the local stock shows (same message as the website).
- Checkout discount, payment mode, customer — whatever `create_sale` accepts, nothing more.

### 6.3 Offline invoice numbers
The website's numbers `INV-YYYYMMDD-NNNN` come only from the server. Offline you can't
reach it, so each computer gets its **own series**: `INV-D<device no>-YYYYMMDD-NNNN`
(e.g. `INV-D2-20261210-0007`). GST rules allow more than one invoice series as long as each
is consecutive and unique.
- Device number: assigned by the server the first time the app signs in online (new table
  `desktop_devices`: id, store_id, device_no, name, created_at, last_seen_at; migration
  written, NOT applied). Never generated on the computer.
- The counter per day is kept in SQLite inside the same transaction that saves the bill.
- When the bill reaches the server it **keeps the printed number** (the customer has that
  paper). The server must refuse a duplicate number for the same store.
- **Owner decision needed** (write it as a question in your phase-4 summary, don't decide):
  is this series format OK for their CA? Alternative: print "Provisional bill" offline and
  issue the real INV number on sync.

### 6.4 Sending to the server (server side)
New RPC `public.create_offline_sale(...)` in a **new migration (NOT applied)**. Do **not**
modify `create_sale`. It must:
- be `SECURITY DEFINER` with `set search_path`, check the caller's store, role and the
  **same billing gate** as `create_sale`;
- take `p_client_request_id uuid` and be idempotent exactly like `create_sale` (same id →
  return the existing sale, no second bill);
- take `p_sold_at timestamptz` (when the bill was made offline; refuse if in the future or
  more than 72 h before the device's last online check), `p_device_id`, `p_invoice_no`;
- re-check every line: medicine and batch belong to the store, price > 0 and ≤ batch MRP,
  GST maths; reject the whole bill only for these *tampering* problems;
- **stock**: if a batch has less stock than sold (another counter sold it meanwhile),
  **still save the bill**, take the remaining stock from the next FEFO batch, and if the
  total is still short, record the shortfall in a new `sale_stock_issues` table
  (sale_id, medicine_id, batch_id, short_qty, resolved_at) instead of letting stock go
  negative silently or refusing. The bill was already given to the customer;
- set the sale date from `p_sold_at` (India day), write the same audit log entries a
  normal sale writes, and mark the sale `source = 'desktop_offline'` (new nullable column);
- return `{ saleId, invoiceNo, stockIssues: [...] }`.
Route `POST /api/desktop/sync` calls it **one bill per request**, in the order made.
Add an owner-visible list "Bills from offline counter with stock problems" (a small card on
the dashboard or a filter on the sales list — choose the simplest that fits existing UI,
phone-first) so the owner can fix stock. Plain words.

### 6.5 Sending from the computer (outbox)
- SQLite table `outbox` (id uuid, payload json, created_at, attempts, last_error, sent_at,
  server_sale_id). A bill is written to `outbox` and its local stock update **in one
  transaction**, before printing.
- Sender runs in main: one at a time, oldest first; on network error back off
  (5 s → 30 s → 2 min → 5 min); on a server "rejected" answer (tampering / not allowed)
  stop retrying that bill, keep it, and show it in red in "Bills waiting" with the reason
  in plain words and a "Show bill" button. Never delete unsent bills. Never edit a sent one.
- Closing the app with unsent bills: ask "3 bills are not sent yet. They are safe on this
  computer and will be sent next time you open RxSync with internet." [Close] [Keep open].
- Signing out with unsent bills: block it, same message.

### 6.6 Offline limits
- No snapshot yet → Offline Counter says "Open RxSync once with internet to get started."
- Last good online check older than 72 h, or snapshot says plan expired / suspended / user
  inactive / no billing permission → billing locked: "Connect to the internet to continue."
- Each offline bill stores the signed-in user id from the snapshot; the server rejects it
  if that user is not in that store.

### 6.7 Printing
- `webContents.getPrintersAsync()` lists printers; the owner picks the receipt printer once
  in the Offline Counter settings (stored in SQLite).
- Receipt HTML generated from the same fields the website's receipt uses (check
  `src/lib/receipt-pdf.ts` and the invoice print pages for what must be on it: GSTIN,
  invoice no, HSN, GST split, MRP, batch, expiry). Print from a hidden `BrowserWindow`
  loaded with `app://` content using `webContents.print({ silent: true, deviceName })`.
  Verify the exact option names in the current webContents docs before using them.
- 80 mm thermal and A4 layouts.

---

## 7. Website changes

### 7.1 "Get the Windows app" in the header (for every signed-in user)
- In `src/components/app-header.tsx` (or the nearest header slot — check `brain.md` header
  conventions), add a small download icon button with a tooltip "Windows app".
- Click → dialog (follow the dialog sizing rules in `brain.md`): what it does in plain
  words ("Keep billing when the internet goes off. Bills are sent automatically when it
  comes back."), a **Download for Windows** button, and the version.
- First time only, a small dismissible dot/badge on the icon; dismissal saved in
  `localStorage` (`rx_desktop_promo_dismissed`). Don't nag after that.
- **Hidden** when `window.rxDesktop?.isDesktop` (already in the app) and on phones
  (it's useless there). On a Mac/Linux desktop browser show the dialog but say
  "Available for Windows computers."
- Download link points to a stable URL: `https://<site>/download/windows` (new route)
  which redirects to the latest installer on this repo's **GitHub Releases**
  (`https://github.com/sonnarsuraj/RxSync/releases/latest/download/RxSyncSetup.exe`).
- All strings in `messages/{en,hi,mr}.json` → `Desktop.*`.

### 7.2 Other site changes
- `/desktop/sign-in`, `/desktop/complete`, `/api/desktop/ping`, `/api/desktop/snapshot`,
  `/api/desktop/sync`, `/api/desktop/register-device`, `/download/windows`.
- Check each new page/route against `src/proxy.ts` (auth gate) and the CSP in
  `next.config.ts`; add only what's needed (e.g. the `rxsync:` redirect target).
- Rate-limit the code endpoints like other sensitive routes in the repo.
- Google button: use the desktop flow only when `window.rxDesktop?.isDesktop`.

---

## 8. Packaging, updates, signing

- `npm run make` in `desktop/` produces `out/make/squirrel.windows/x64/RxSyncSetup.exe`
  plus `RELEASES` and `.nupkg` files. App name "RxSync", icon from `public/icon.png`
  converted to `.ico` (256/128/64/48/32/16).
- Handle Squirrel's install/update/uninstall launch events (`electron-squirrel-startup`)
  and call `app.setAppUserModelId('com.squirrel.RxSync.RxSync')` (match the real
  package/exe names) so notifications and shortcuts work.
- **Auto-update**: the repo is public, so use `update-electron-app` with the free
  `update.electronjs.org` service (needs public GitHub repo + builds on GitHub Releases;
  code signing is required by that service only on macOS). Checks at start and every
  10 minutes; when downloaded, a quiet bar "New version ready — Restart" (never force a
  restart mid-bill; never restart with unsent bills — send them first).
- Releases are made by the owner. Write a GitHub Actions workflow
  `.github/workflows/desktop-release.yml` that builds on `windows-latest` when a tag
  `desktop-v*` is pushed and uploads to a **draft** release (Forge `publisher-github`,
  `GITHUB_TOKEN` only). Do not run it, do not create tags.
- **Code signing**: without it, Windows SmartScreen shows "Windows protected your PC" and
  the user must click "More info → Run anyway". Prepare for signing but leave it off:
  in `forge.config.ts`, read signing settings from env vars and skip signing when they're
  absent. In the README, explain the owner's options (Azure Artifact Signing — cheapest,
  removes SmartScreen warnings, only available in some countries, check India; or an EV
  certificate from DigiCert/Sectigo/GlobalSign/SSL.com on a hardware token or cloud
  signing). The owner decides.

---

## 9. Phases — stop after each one for Claude's review

Each phase ends with: all checks green (section 10), a local commit, and a short summary
listing files changed, migrations written (NOT applied), what you tested by hand, and open
questions. Then **stop**.

**Phase 1 — Shell.** `desktop/` scaffold (Forge + Vite + TS), window loading the live site
with the persistent session, every item in section 3, single-instance lock, simple menu
(Reload, Zoom, Print, Quit; no DevTools in packaged builds), remembers window size,
root build kept clean (2.2). Email login works. `npm run make` builds an installer.

**Phase 2 — Google sign-in + website header.** Section 4 and section 7.1 / `/download/windows`.

**Phase 3 — Online/offline + snapshot (read-only).** Section 5, 6.1, SQLite, the Offline
Counter page with medicine search and stock — no billing yet.

**Phase 4 — Offline billing + sending.** Sections 6.2–6.6, the device registration, the
migrations (NOT applied), the RPC, the sync route, the owner's "stock problems" list.

**Phase 5 — Printing, updates, release workflow.** Sections 6.7 and 8.

---

## 10. Checks (all must pass before each commit)

Root (website):
```
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit -p .
npx eslint --quiet src scripts
npm run test:pure
npx next build
```
(`tsc` killed by low memory prints nothing; redirect to a log file and check the exit code.)

Desktop:
```
cd desktop
npx tsc --noEmit -p .
npm test            # node tests for src/shared: pricing = create_sale, FEFO, India day,
                    # GST split, MRP cap, invoice numbering, outbox idempotency
npm run make        # installer builds
```
Tests you must write (minimum): MRP cap; rate change > 0 and ≤ MRP; FEFO skips expired
batches using the India date at 23:30 and 00:30 IST; GST back-calculation matches the
server for 5/12/18%; free qty deducts stock but not revenue; daily invoice counter resets
at India midnight and never repeats after an app restart; outbox keeps a bill after a
crash between save and send (simulate); same `client_request_id` sent twice = one sale
(SQL test file written for the RPC, run by the owner later on the QA project).

Manual test script to write into `desktop/README.md` (owner runs it): install, sign in
with email and Google, unplug the network, make 3 bills, print one, close and reopen the
app, plug the network back, watch "3 bills sent", check them in the website's sales list.

---

## 11. Do NOT

- Don't apply migrations, push, tag, publish releases, or deploy.
- Don't put any key or secret in `desktop/` or the installer.
- Don't copy/bundle the Next.js app into Electron, and don't turn on `nodeIntegration`,
  turn off `sandbox`/`contextIsolation`/`webSecurity`, or expose `ipcRenderer`.
- Don't change `create_sale`, `next_daily_doc_number`, the billing gate, the single-session
  gate, RLS policies of existing tables, or how the website numbers its invoices.
- Don't make purchases, returns, reports, accounts or settings work offline.
- Don't use the deprecated sync `safeStorage` functions.
- Don't write UI words like "sync", "queue", "offline-first", "Electron", "SQLite".

## 12. When you finish a phase, update docs
- `brain.md`: add `desktop/` to the file structure and a short "Desktop app" section
  (how online/offline works, the new routes, the new migrations marked NOT applied).
- `SPECS.md` Decision Log: one line per real decision (e.g. "Desktop app loads the live
  site; offline is a separate counter page, because the site needs its server").

---

# PART 2 — Whole app offline (Phases 6–10)

Phases 1–5 are done and reviewed (review fixes 2026-12-10 are in `brain.md` → "Desktop app";
read them first, they set the rules below). The owner now wants **the whole app to work
without internet**, not only the counter. Same ground rules as section 0. Stop after each
phase for Claude's review.

## 13. How "whole app offline" works (don't change this design)

The website can't run offline: every screen uses server actions, `src/proxy.ts`, cookies
and server rendering. So "offline" means the **Offline app** (`desktop/src/renderer/`)
grows from one counter page into a real app with the screens a shop uses every day,
reading and writing the **local SQLite copy**. Online, the window still shows the live site.

Three kinds of work, and every screen belongs to exactly one:

| Kind | Offline behaviour | Screens |
|---|---|---|
| **A. Look up** | Read from the local copy, show "Data on this computer updated 10:42" | stock & batches, expiry list, customers + udhaar balance, suppliers + balance, bill history, held bills, reorder list, daily collection |
| **B. Write & send later** | Saved locally in the outbox, sent in order when online, re-checked by the server, "saved and flagged" (never dropped) when something changed meanwhile | counter bills (done), sale returns, udhaar payments received, new customer, purchase entry (stock in), supplier payments, expenses, stock adjustments, held bills |
| **C. Needs internet** | Shows "Needs internet" with a plain reason | sign up / first sign-in, plan & payments, team & roles, settings, admin, GST filing (GSTR-1 export), Scan Bill photo reading, WhatsApp / email sending, sale edit of an already-sent bill, reports older than the local copy |

C stays online **on purpose** (money, security or legal filings that must use the server's
truth). Don't move anything out of C without the owner asking.

## 14. Rules for every offline write (kind B)

1. **One outbox for everything.** Extend the outbox row with `kind` (`sale`, `sale_return`,
   `customer_payment`, `customer_new`, `purchase`, `supplier_payment`, `expense`,
   `stock_adjustment`) plus `storeId` and `userId` (already on sale bills). Same sender, same
   order (oldest first, across kinds), same retry rules: only the server's `rejected: true`
   stops retrying.
2. **One server RPC per kind**, in new migrations (NOT applied), each `SECURITY DEFINER`,
   `set search_path = ''`, store + role + billing-gate checks, idempotent on
   `p_client_request_id`. Before writing one, read the latest definition of the online
   function it copies (e.g. `create_sale_return`, the purchase actions in
   `lib/actions/purchases.ts`, customer payment code) and match its rules line by line,
   exactly like `create_offline_sale` does. **Never modify the online functions.**
3. **Temporary ids.** Things created offline (new customer, new medicine from a purchase,
   new batch) get a local id `tmp:<uuid>`. Later outbox items may point at them. When the
   server answers, it returns the real id; the sender **rewrites every later outbox item**
   that uses that temporary id, in one SQLite transaction, before sending the next item.
   Write this as a pure function in `desktop/src/shared/` with tests.
4. **Local copy updates immediately** (stock down on a bill, up on a purchase, balance
   down on a payment …), in the same SQLite transaction as the outbox row, so the next
   screen shows the right numbers. After a successful send, refresh from the server.
5. **Document numbers.** Offline returns use the computer's own series like bills:
   `SRET-D<n>-YYYYMMDD-NNNN` / `RET-D<n>-…`, counter per device and India day (same code as
   `INV-D`). Purchases keep the supplier's bill number. GSTR-1 already reads each series
   on its own row (`docSeries` in `lib/gstr1.ts`) — check it also groups returns by series.
6. **Saved and flagged, not refused**, when the world changed meanwhile: stock already
   gone (`sale_stock_issues`), return of more than was sold (flag, owner decides), credit
   over limit, supplier balance different. **Refused** only for tampering or not allowed
   (role, price above MRP, staff below cost, unknown store data). Owner sees all flags on
   one dashboard card "From the computer — please check" (extend the existing
   `offline-stock-issues-card.tsx`; phone-first, plain words).
7. **Who did it.** Every RPC records the user from the outbox row (if still in the store),
   like `p_billed_by`.
8. **72-hour lock** applies to all writes, same as billing.

## 15. Bigger local copy (snapshot)

Extend `GET /api/desktop/snapshot` (paged, RLS, own store only — still never the service
role) with: suppliers (+ balance), last 90 days of sales with lines (bill history and
returns need them), customer udhaar balances and last 90 days of their entries, held bills,
reorder levels, expense categories. Owner/pharmacist only for cost prices and supplier
balances (match what the website hides from staff — check `canViewCost` and the role
checks in each page). Big stores: send changes since the last snapshot
(`updated_at > p_since`) instead of everything each time; full copy once a day.

## 16. Phases

- **Phase 6 — Look-up screens (kind A)** + bigger snapshot + offline app navigation
  (sidebar like the website, same words from `messages/*.json`). No writes yet.
- **Phase 7 — Outbox for all kinds** (rules 1, 3, 4, 7) with tests, then **sale returns**
  and **udhaar payments received** + **new customer**.
- **Phase 8 — Purchase entry offline** (stock in, new medicine, new batch, supplier bill
  number, GST-inclusive costs; follow `brain.md` purchase rules and the Pkg rules in
  `lib/pack-text.ts` so strip/piece units are never mixed) + **supplier payments**.
- **Phase 9 — Expenses, stock adjustments, held bills.**
- **Phase 10 — Owner flags card + local daily summary** ("Today so far", computed from the
  local copy, marked "until sent" while anything is waiting).

## 17. Tests you must add (minimum)

Temporary-id rewrite (customer made offline, then a bill on credit for that customer, then
a payment — all three arrive in order with real ids); return of an offline bill not yet
sent (must wait for the bill, never go first); purchase offline then a bill from the new
batch; stock never shown negative locally; two kinds interleaved keep their order;
every RPC: same `client_request_id` twice = one record (SQL test file for the owner).
