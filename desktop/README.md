# RxSync Windows Desktop App

The RxSync Windows desktop app wraps the live RxSync web app when online and provides a local **Offline Counter** when the internet drops (added in Phases 3–4).

## Development

```bash
cd desktop
npm install
npm start
```

To point the desktop window at a local Next.js dev server or a Vercel preview URL:

```bash
RXSYNC_URL=http://localhost:3000 npm start
```

## Checks & Packaging

```bash
cd desktop
npx tsc --noEmit -p .
npm test
npm run make
```

`npm run make` produces `out/make/squirrel.windows/x64/RxSyncSetup.exe` along with `RELEASES` and `.nupkg` files.

## Code Signing (Windows)

Without code signing, Windows SmartScreen displays **"Windows protected your PC"** ("More info → Run anyway").

`forge.config.mts` reads `WINDOWS_CERTIFICATE_FILE` and `WINDOWS_CERTIFICATE_PASSWORD` from the environment and skips signing when they are absent.

Signing options for the owner to decide before public release:

- **Azure Artifact Signing**: lowest-cost cloud signing option that removes SmartScreen warnings (check country availability for India).
- **EV Code Signing Certificate**: from DigiCert, Sectigo, GlobalSign, or SSL.com (hardware token or cloud signing).

## Honest Limits

- **Single-session gate**: signing in on the desktop app ends active sessions on other devices, matching the website (`/session-conflict`).
- **Offline counter limits** (once Phases 3–4 are enabled):
  - Two computers billing offline at the same time can both sell the last strip; the server saves the bill and flags any stock shortfall for the owner to resolve.
  - Offline bills use a per-computer invoice number series.
  - Offline billing locks after **72 hours** without a successful online check until the internet returns.

## Offline Pricing Reference

- Matched line-by-line against:
  - `public.create_sale`: `supabase/migrations/20261207130000_block_staff_below_cost.sql`
  - `private.next_daily_doc_number`: `supabase/migrations/20261202140000_supplier_returns.sql`

## Manual Verification Script (Owner)

1. Install `RxSyncSetup.exe` from `desktop/out/make/squirrel.windows/x64/` (or a GitHub draft release).
2. Sign in with **email + password**, then sign out and sign in with **Google** (confirms system-browser sign-in + `rxsync://auth` return).
3. Wait ~10 seconds on the dashboard so the store's medicines, batches, and customers are saved locally.
4. Unplug the network / turn off Wi-Fi. Confirm the banner appears and open the **Offline Counter**.
5. Make **3 bills** (e.g., cash, UPI, and Udhaar with a customer). Print one receipt to confirm your thermal/A4 printer.
6. Close and reopen the app while offline; confirm the 3 bills are still listed under **Bills waiting to send** and stock remains reduced.
7. Plug the network back in; watch **"3 bills sent"** / **"All bills sent"** and verify all 3 bills appear in the website's sales list with their `INV-D<n>-...` numbers.
