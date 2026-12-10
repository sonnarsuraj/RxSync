# Build prompt: RxSync Bill OCR Service (separate project)

Copy everything below the line into the AI coding tool you use for the NEW project (Claude Code, Gemini,
Cursor…). It is self-contained: the new project does not need access to the RxSync code.

---

## 0. What you are building

A small, standalone **OCR web service** that reads an Indian pharmacy **supplier / distributor purchase bill**
(phone photo, scanned image, or PDF) and returns the bill as **structured JSON**: supplier, invoice
number/date, totals, and every line item (product, batch, expiry, qty, free, MRP, rate, discount, GST, amount).

Its only client is **RxSync**, a pharmacy billing SaaS (Next.js on Vercel). RxSync already has this feature using
Google Gemini. This service will replace that paid AI call with an open-source OCR engine (Tesseract first; other
engines such as PaddleOCR may come later), **without RxSync's screens changing**. So the most important rule is:

> **The response JSON must match the contract in section 2 exactly.** RxSync validates it with a strict schema.
> Anything that does not match is rejected, and the owner sees "could not read the bill".

RxSync already does all of the following after it receives your JSON, so **you must NOT do them**:
- matching the supplier and medicines to its database;
- GST-slab snapping for display;
- checking the line totals against the bill total;
- strip → tablet conversion;
- the preview screen the owner checks before saving.

Your job is only **image/PDF → faithful JSON**, plus honest confidence values and warnings.

---

## 1. Non-negotiable rules

1. **Never invent data.** If a batch number, expiry, HSN, MRP, GST % or any other field is blank, unreadable or
   doubtful on the paper, return `null` for it and add a warning. A wrong batch or expiry on a medicine is
   worse than an empty one: the owner fills empty fields, but may not notice a wrong one.
2. **Never copy a value from the row above or below** to fill a gap.
3. **Numbers are JSON numbers** (`632`, not `"632.00"`). **Dates are `YYYY-MM-DD`** strings.
4. **Stateless and private:**
   - Process files in memory.
   - Do not store the images or the extracted text.
   - Do not log bill contents. Log only request id, file count, total bytes, page count, engine, duration and
     error code.
   - Delete any temp files in a `finally` block.
5. **Server-to-server only:**
   - Every request needs `Authorization: Bearer <OCR_SERVICE_KEY>`.
   - No CORS headers. Browsers never call this service; RxSync's server does.
6. **Same limits as RxSync:**
   - 1–4 files per request, ≤ 4 MB in total.
   - Accepted types: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`.
   - A PDF has at most 4 pages; OCR only the first 4.
7. **Fast enough for a shop counter:** one photo page in ≤ 15 s, 4 pages in ≤ 40 s. RxSync gives up after
   45 s.
8. **Tested against real bills** (section 7) before you call anything "done".

---

## 2. API contract (must match exactly)

### 2.1 `POST /v1/extract-bill`

**Request**
- Headers: `Authorization: Bearer <OCR_SERVICE_KEY>`.
- Body: `multipart/form-data`, with one or more parts named **`files`** (same name RxSync already uses).
- Optional query: `?debug=1`. Also returns `meta.rawText`. Only honour it when `ALLOW_DEBUG=true` in env.

**Success `200`**
```json
{
  "ok": true,
  "bill": { /* ExtractedBill, see 2.2 */ },
  "meta": {
    "engine": "tesseract",
    "engineVersion": "5.x / tesseract.js 5.x",
    "pages": 1,
    "durationMs": 8123,
    "confidence": 0.82,
    "warnings": ["line 3: batch unreadable", "bill total not found"],
    "rawText": ["…page 1 text…"]
  }
}
```

**`meta` fields:**
- **`confidence`** (0–1) is your overall honest estimate. Base it on the share of lines whose
  `qty × rate − discount ≈ amount`, whether the total matched, and the OCR word confidences.
- **`warnings`** are short plain-English strings: one per doubtful field or row, plus document-level ones.
- **`rawText`** only appears in debug mode.

**Errors.** Always return JSON `{ "ok": false, "error": "<code>" }` with these exact codes and statuses (RxSync
maps them to messages in 3 languages):

| Situation | HTTP | `error` |
|---|---|---|
| Missing / wrong API key | 401 | `unauthorized` |
| No files, more than 4 files, wrong type, unreadable/corrupt file | 400 | `invalidFile` |
| Total size over 4 MB | 413 | `fileTooLarge` |
| Too many requests (per key, e.g. 30 per 5 min) | 429 | `rateLimited` |
| Read the document but found no item rows | 422 | `noItemsFound` |
| Took longer than the limit | 504 | `timeout` |
| Anything else | 502 | `extractionFailed` |

### 2.2 `ExtractedBill` schema (exact)

This is RxSync's real Zod schema. Copy it into the new project, in `src/contract.ts`, and validate your own
output with it before responding. If your output fails validation, fix it or return `extractionFailed`; never
send invalid JSON.

```ts
import { z } from "zod";

export const extractedBillItemSchema = z.object({
  rawName: z.string().trim().min(1),                 // product name as printed, incl. strength/pack words
  hsnCode: z.string().trim().nullable().optional(),
  manufacturerCode: z.string().trim().nullable().optional(), // the "MFG"/"Co." column, e.g. "SKM", "HIMA"
  packText: z.string().trim().nullable().optional(), // pack column as printed: "10", "1x10", "15'S", "100ML"
  batchNo: z.string().trim().nullable().optional(),
  /** YYYY-MM-DD. Bill shows MM/YY (e.g. 06/28) -> LAST day of that month (2028-06-30). Blank -> null. */
  expiryDate: z.string().trim().nullable().optional(),
  mrp: z.number().min(0).nullable().optional(),
  quantity: z.number().min(0),                       // billed qty only (without free)
  freeQuantity: z.number().min(0).default(0),        // "Free"/"Sch"/"Bonus" column, or "10+1" -> 1
  rate: z.number().min(0),                           // unit rate as printed
  discountPercent: z.number().min(0).max(100).default(0),
  gstPercent: z.number().min(0).max(100).nullable().optional(),
  lineAmount: z.number().min(0).nullable().optional(), // printed line Amount/Value
});

export const extractedBillSchema = z.object({
  supplier: z.object({
    name: z.string().trim().nullable().optional(),
    gstin: z.string().trim().nullable().optional(),   // 15 chars, e.g. 27BJKPD6080K1ZX
    phone: z.string().trim().nullable().optional(),
    address: z.string().trim().nullable().optional(),
    drugLicenseNo: z.string().trim().nullable().optional(),
  }),
  billedTo: z.object({
    name: z.string().trim().nullable().optional(),
    gstin: z.string().trim().nullable().optional(),
  }).optional(),
  invoice: z.object({
    invoiceNumber: z.string().trim().nullable().optional(),
    invoiceDate: z.string().trim().nullable().optional(),   // YYYY-MM-DD (Indian bills print DD/MM/YY[YY])
    paymentMode: z.enum(["cash", "credit", "upi", "bank", "unknown"]).default("unknown"),
    /** true = printed rates/amounts already include GST; false = GST is added below the taxable total. */
    isGstInclusive: z.boolean().nullable().optional(),
    grossAmount: z.number().min(0).nullable().optional(),  // taxable / goods value before tax
    taxAmount: z.number().min(0).nullable().optional(),    // CGST+SGST (or IGST) total
    netAmount: z.number().min(0).nullable().optional(),    // final payable (grand total)
  }),
  items: z.array(extractedBillItemSchema).min(1),
});
export type ExtractedBill = z.infer<typeof extractedBillSchema>;
```

**Item order:** keep the items in printed order, across all pages. Page 2 items come after page 1 items. If a
column header repeats on page 2, do not turn it into an item.

### 2.3 Other endpoints

- `GET /health` returns `{ "ok": true }`. No auth; used by uptime checks.
- `GET /v1/version` (auth) returns `{ "engine": "...", "engineVersion": "...", "service": "<git sha>" }`.

---

## 3. How the bills look (domain knowledge)

Indian pharma distributor bills (Marg, Tally, BUSY, GoFrugal, custom software prints) usually have:

- **Header block:**
  - distributor name (largest text at the top), address, phone;
  - **GSTIN** (regex `\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]`);
  - **D.L. No.** (e.g. `20B/21B-…`, or labelled "D.L. No." / "DL No");
  - "TAX INVOICE";
  - Invoice No (e.g. `INV-20261031-0002`, `GST/1234`, `A-0456`), Date, sometimes "Sales Man";
  - "Billed To / Buyer / To" block with the shop's name and GSTIN. This is the BUYER, not the supplier:
    never put it into `supplier`.
- **Item table:** column headers vary. Map these synonyms (case-insensitive, OCR-tolerant):
  - Sr / Sn / S.No / #
  - MFG / Mfr / Co / Comp / Company
  - HSN / HSN Code
  - Product / Product Name / Item / Description / Particulars
  - Pack / Packing / Pkg
  - Qty / Quantity
  - Free / Sch / Scheme / Bonus
  - Batch / Batch No / B.No
  - Exp / Expiry / Exp. Dt
  - MRP
  - Rate / PTR / Price / Net Rate
  - Dis% / Disc / Disc% / CD%
  - GST% / Tax% / IGST% / (CGST% + SGST%, summed)
  - Amount / Amt / Value / Net Amt / Total
- **Totals block:**
  - Taxable Value / Gross / Sub Total;
  - CGST, SGST (or IGST) amounts;
  - Round Off;
  - **Grand Total / Net Amount / Bill Amount**;
  - "Amount in words", which can confirm the grand total.
- **GST slabs:** 0, 5, 12, 18 (28 is rare). If a GST % reads as something else, return it as read and add a
  warning. Don't change it; RxSync snaps it.
- **Expiry formats:** `06/28`, `6/28`, `06-28`, `JUN-28`, `06/2028`. Always convert to the last day of the
  month (`2028-06-30`).
- **Invoice date:** DD/MM/YY or DD/MM/YYYY. `31/10/26` means `2026-10-31`. Never read it as MM/DD.
- **GST inclusive or exclusive:**
  - If `sum(lineAmount) ≈ taxable value`, and the tax is added below the total, then `isGstInclusive = false`.
  - If `sum(lineAmount) ≈ grand total`, then `isGstInclusive = true`.
  - If you can't tell, return `null`.
- **Free goods:** these appear as a separate column or as `10+1` inside Qty.

**Real examples to use as test fixtures:**
- **Kirti Enterprises** (A4 sheet photographed on a table, bill printed in one corner, lots of white paper
  around it):
  - 1 item: `H. Narasimha G. Cap`, MFG `HIMA`, Pack 10, Qty 9, Batch `NGS2507`, Exp `06/28`, MRP 790.00,
    Rate 632.00, GST 5.00, Amount 5688.00;
  - taxable 5417.14, CGST 135.43, SGST 135.43, Grand Total 5688.00;
  - so this bill is GST-inclusive.
- **Sadhana Agencies:** 2,234.08 taxable + 193.00 tax = 2,427.08, printed total 2,427 (GST-exclusive, round-off
  −0.08).

Ask the owner for 10–20 more real bills (different distributors, phone photos, PDFs) and add them to the
fixtures.

---

## 4. Processing pipeline (build it in this order)

Wrap every stage in its own function with its own unit tests.

### 4.1 Input and PDF handling
- Check the limits and types (section 1.6) before doing any heavy work.
- **PDF:**
  - **Try the text layer first** (e.g. `pdfjs-dist` in Node, or `pdfplumber` in Python). Digital PDFs
    exported from billing software have perfect text with x/y positions, so no OCR is needed. This is the
    most accurate path; use it whenever the text layer has the item-table words.
  - **Otherwise** rasterise each page at 300 DPI and continue as an image.

### 4.2 Image preprocessing (sharp in Node, or OpenCV in Python)
1. Apply EXIF orientation.
2. **Crop to the paper / the printed area.** Phone photos show the table, other papers and lots of blank margin
   (see the Kirti photo). Find the largest bright quadrilateral or the text bounding box, crop to it, and
   perspective-correct it if you can.
3. **Auto-rotate 0/90/180/270:** use Tesseract OSD or try all 4 and keep the one with the best mean
   confidence. Then **deskew** small angles.
4. Convert to grayscale, normalise contrast (CLAHE), and **upscale** so text is about 30 px high (small bills
   photographed from far need 2–3×). Then apply adaptive threshold or light denoise. Keep both a thresholded
   and a grayscale version; OCR both if confidence is low, and keep the better one.

### 4.3 OCR (behind an engine adapter)
```ts
export interface OcrWord { text: string; conf: number; x0: number; y0: number; x1: number; y1: number }
export interface OcrPage { width: number; height: number; words: OcrWord[] }
export interface OcrEngine { name: string; version: string; recognize(img: Buffer): Promise<OcrPage> }
```
- Implement `TesseractEngine` first:
  - in Node use `tesseract.js` v5+; in Python use `tesserocr` / `pytesseract`;
  - language `eng`;
  - **bundle the `.traineddata` file in the project**, never download it at runtime;
  - PSM 6 or 4 for tables;
  - keep `preserve_interword_spaces`.
- Keep the engine choice in env (`OCR_ENGINE=tesseract|paddle|...`). A later PaddleOCR engine must only need a
  new adapter, with no changes to parsing.
- Reuse the OCR worker across requests in the same warm instance. Don't create a new worker per page.

### 4.4 Layout → table rows (the hard part; most effort goes here)
1. Group words into **lines** by y-overlap.
2. **Find the header row:** the line with the most column-synonym hits (section 3).
3. Build **column x-ranges** from the header word positions: each column runs from the midpoint with its left
   neighbour to the midpoint with its right neighbour.
4. Collect the **item rows** below the header until the totals block starts (a line with "Taxable",
   "Gross", "Sub Total", "CGST", "Grand Total", "Net Amount", "Total", or the GST-class summary table).
5. Assign each word to a column by its x-centre.
6. A row without Sr/Qty/Amount whose text sits only in the product column is a **continuation of the previous
   product name**. Append it.
7. Columns that are missing on the bill stay `null`. Never shift values left or right to fill them.

### 4.5 Field parsing and cleanup
- **Numeric columns:**
  - fix common OCR confusions: `O→0`, `o→0`, `l/I/|→1`, `S→5`, `B→8`, `,→.` (decimal) or removed
    (thousands);
  - strip `₹`, `Rs`, `%`.
- **Text columns (batch, names):** do NOT apply digit fixes. Batches really contain letters, like `NGS2507`.
- **Qty `10+1`:** quantity 10, freeQuantity 1.
- **Header fields:** use regexes for GSTIN, phone (Indian 10-digit, optional +91/0), invoice number (the value
  after "Invoice No/Bill No/Inv No"), date, and D.L. No.
- **Supplier name:** the largest-font line in the top-left block that isn't "TAX INVOICE" and doesn't contain
  "Billed to".

### 4.6 Self-check and confidence (cheap, catches most OCR errors)
For each row:
- **Check the maths:** does `qty × rate × (1 − disc/100) ≈ lineAmount` hold, within ₹1 or 1%?
  - If not, try the single-character fixes above on qty/rate/amount and keep a fix that makes it hold.
  - If nothing works, keep the values as read and add a warning (`line 4: qty×rate doesn't match amount`).
- **Expiry:** if it isn't a valid future-ish month (year 2000–2045), set it to `null` and add a warning.
- **GSTIN:** if it fails the format and checksum, keep it as printed and add a warning.

For the whole document:
- **Check the total:** does sum of line amounts (+ tax if exclusive) ≈ grand total? Use that to set
  `isGstInclusive`.
- **Score confidence** from:
  - the share of rows that pass the maths check;
  - whether the total matches;
  - the mean OCR word confidence;
  - whether a header was found.

### 4.7 Supplier layout memory (phase 2, optional)
Store per-GSTIN column layouts in a JSON file in the repo (`templates/<gstin>.json`), not a database. When a
known GSTIN is found, use its column map directly. This greatly improves bills that come again and again from
the same distributor.

---

## 5. Tech stack and hosting (read before choosing)

**Recommended v1: TypeScript on Vercel**
- Next.js (App Router) route handlers, or plain Vercel Functions on the **Node.js runtime** (not Edge).
- `tesseract.js` (WASM), `sharp`, `pdfjs-dist`, `zod`.
- `vitest` for tests.

**Vercel facts that limit the design:**
- **Request body:** at most 4.5 MB. That is why the contract caps uploads at 4 MB; RxSync already compresses
  photos before uploading.
- **Function size:** the bundle must stay under ~250 MB unzipped. Bundle only `eng.traineddata` (a "fast" or
  "best" model of about 4–15 MB).
- **No GPU, limited CPU.** Set `maxDuration` to 60 s in the route config, and check the limit on your Vercel
  plan.
- **Memory:** set it in `vercel.json` (e.g. 2048 MB). Image work is memory-heavy.
- **Cold starts:** tesseract.js init takes ~1–3 s. Keep the worker module-level so warm calls reuse it.

**PaddleOCR ("Baidu OCR"):**
- Baidu's open-source PaddleOCR is usually more accurate than Tesseract on phone photos and tables.
- But `paddlepaddle` plus its models is far larger than Vercel's function size limit. **It will not run on
  Vercel.**
- If you choose it, build it as a **Docker** service (FastAPI + PaddleOCR) on Google Cloud Run, Render,
  Railway, Fly.io or Hugging Face Spaces, **behind the same API contract**.
- Baidu's *cloud* OCR API is a paid service like Gemini, so it doesn't meet the "free" goal.

**Plan:**
1. Ship v1 = Tesseract on Vercel, with the contract, fixtures and accuracy report.
2. If accuracy on phone photos isn't good enough, add a `PaddleEngine` in a Docker deployment with the same
   contract. RxSync then only changes one URL.

---

## 6. Project layout

```
rxsync-bill-ocr/
  src/
    contract.ts            # zod schema (section 2.2) + error codes
    app/api/v1/extract-bill/route.ts   # or api/extract-bill.ts (Vercel Functions)
    app/api/health/route.ts
    app/api/v1/version/route.ts
    lib/auth.ts            # bearer key check (timing-safe compare)
    lib/limits.ts          # file count/size/type checks, rate limit
    lib/pdf.ts             # text layer + rasterise
    lib/preprocess.ts      # crop, rotate, deskew, enhance
    lib/engines/tesseract.ts  # OcrEngine adapter
    lib/layout.ts          # words -> lines -> header -> columns -> rows
    lib/parse.ts           # field parsing, OCR-confusion fixes, dates, GSTIN
    lib/validate.ts        # row maths, totals, GST mode, confidence, warnings
    lib/extract.ts         # orchestrates the pipeline, enforces the time budget
  tessdata/eng.traineddata
  fixtures/<name>/input.(jpg|pdf)   fixtures/<name>/expected.json
  scripts/eval.ts          # runs all fixtures, prints the accuracy report
  tests/*.test.ts
  vercel.json  .env.example  README.md
```

**Environment variables (`.env.example`):**
```
OCR_SERVICE_KEY=           # long random string; the same value goes into RxSync's env
OCR_ENGINE=tesseract
ALLOW_DEBUG=false
RATE_LIMIT_PER_5MIN=30
```

---

## 7. Testing and acceptance

- **Unit tests:**
  - every parser: dates, expiry → last day, `10+1`, OCR confusions, GSTIN, phone, the synonym header finder,
    column assignment, product-name continuation lines, totals detection, GST-mode detection;
  - the contract: every success response passes `extractedBillSchema`;
  - every error path returns the right status and code.
- **`npm run eval` (`scripts/eval.ts`):** runs every fixture and prints, per bill and overall:
  - items found vs expected;
  - per-field exact-match rate for name, qty, free, rate, MRP, batch, expiry, GST, amount;
  - header fields;
  - whether the total matched;
  - time taken.
- **Acceptance for v1:**
  - **Digital PDFs:** ≥ 98% of item fields exact.
  - **Clear phone photos:** ≥ 85% of item rows fully correct, and 100% of rows found.
  - **Invented values:** zero across all fixtures. A wrong non-null batch or expiry counts as a failure; null is
    fine.
  - **Speed:** 1 photo page ≤ 15 s warm on Vercel.
- Add a **GitHub Action** that runs the tests and eval on every push and fails if accuracy drops.

---

## 8. How RxSync will plug it in (for your information; RxSync's side is done separately)

RxSync will get these env vars:
```
PURCHASE_SCAN_PROVIDER=ocr        # ocr | gemini | auto
OCR_SERVICE_URL=https://<your-service>.vercel.app
OCR_SERVICE_KEY=<same key>
```

Its existing `/api/purchases/scan-bill` route will forward the same `files` to `POST /v1/extract-bill` with
a 45 s timeout.

In `auto` mode, it falls back to Gemini when your service returns an error, or when `meta.confidence < 0.6`.
`meta.warnings` will be shown in the item preview, so write them in plain words.

Keep the contract stable. If it ever has to change, add `/v2/extract-bill` and keep `/v1` working.

---

## 9. Deliverables checklist

- [ ] Service deployed. `GET /health` returns ok; `POST /v1/extract-bill` works with a key and returns 401
      without one.
- [ ] Every response validated against the copied schema; all error codes as in 2.1.
- [ ] Tesseract engine with bundled traineddata; engine adapter interface ready for PaddleOCR.
- [ ] Digital-PDF text-layer path (no OCR when the text exists).
- [ ] Preprocessing: crop, auto-rotate, deskew, enhance.
- [ ] Layout → rows with header synonyms; continuation lines; totals block detection.
- [ ] Row maths and totals self-check, `isGstInclusive`, confidence, plain-English warnings.
- [ ] Fixtures (Kirti, Sadhana and owner bills), `npm run eval` report, CI.
- [ ] No storage or logging of bill contents; timing-safe key check; rate limit.
- [ ] README: run locally, deploy to Vercel, set env, the curl example below, how to add a fixture, how to add
      an engine.

**curl example to include in the README:**
```bash
curl -X POST "$OCR_SERVICE_URL/v1/extract-bill" \
  -H "Authorization: Bearer $OCR_SERVICE_KEY" \
  -F "files=@kirti-bill.jpg"
```
