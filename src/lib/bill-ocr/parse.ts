/**
 * Free bill reading, step 2 of 2: OCR words (text + position) -> ExtractedBill, then a strict self-check.
 *
 * Pure (no OCR engine, no sharp, no DB) so scripts/test-bill-ocr.cjs can test it with word lists. The engine side
 * lives in ./read.ts. Works for any column order: the item table is found by its header row (Sr / HSN / Product /
 * Pack / Batch / Exp / MRP / Qty / Free / Rate / Disc / GST / Amount and their usual spellings), and every value is
 * put under the header it sits beneath.
 *
 * Rule that matters most: a result is only "verified" when every item row's own maths holds AND the rows add up to
 * the total printed on the bill. Anything less is never shown to the owner as read (the route then asks Gemini, or
 * tells the owner to take a clearer photo) - a wrong rate or quantity in stock is worse than no scan.
 */
import type { ExtractedBill, ExtractedBillItem } from "@/lib/purchase-bill-scan";

export type OcrWord = { text: string; conf: number; x0: number; y0: number; x1: number; y1: number };

export type BillOcrOutcome =
  | { kind: "verified"; bill: ExtractedBill; confidence: number }
  | { kind: "notABill" }
  | { kind: "unclear"; reason: string; partial: ExtractedBill | null };

type Line = { y: number; h: number; words: OcrWord[] };
type ColKey =
  | "sr" | "hsn" | "mfg" | "name" | "pack" | "batch" | "exp" | "mrp" | "qty" | "free" | "rate" | "disc" | "gst" | "amount";
type Column = { key: ColKey; x0: number; x1: number; left: number; right: number };

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const clean = (s: string) => s.replace(/[|[\]{}()“”"'`’‘_]+/g, "").trim();
const lower = (s: string) => clean(s).toLowerCase().replace(/[.:]+$/g, "");

// ---------------------------------------------------------------------------------------------------------------
// Lines

/** Groups words into text lines by vertical overlap (tolerant of a slightly tilted photo). */
export function groupLines(words: OcrWord[]): Line[] {
  const ws = words.filter((w) => w.text.trim() && w.y1 > w.y0).sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const lines: Line[] = [];
  for (const w of ws) {
    const cy = (w.y0 + w.y1) / 2;
    const h = w.y1 - w.y0;
    let best: Line | null = null;
    for (const l of lines) {
      if (Math.abs(l.y - cy) <= Math.max(h, l.h) * 0.55 && (!best || Math.abs(l.y - cy) < Math.abs(best.y - cy))) best = l;
    }
    if (best) {
      best.words.push(w);
      best.y = best.words.reduce((s, x) => s + (x.y0 + x.y1) / 2, 0) / best.words.length;
      best.h = Math.max(best.h, h);
    } else {
      lines.push({ y: cy, h, words: [w] });
    }
  }
  for (const l of lines) l.words.sort((a, b) => a.x0 - b.x0);
  return lines.sort((a, b) => a.y - b.y);
}

const lineText = (l: Line) => l.words.map((w) => w.text).join(" ");

// ---------------------------------------------------------------------------------------------------------------
// Numbers / dates

/** OCR digit look-alikes, applied ONLY to numeric columns (never to batch numbers or names). */
const DIGIT_FIX: Record<string, string> = { O: "0", o: "0", D: "0", Q: "0", l: "1", I: "1", "|": "1", "!": "1", i: "1", S: "5", s: "5", $: "5", B: "8", Z: "2", z: "2", G: "6", b: "6", g: "9", q: "9", T: "7" };

/** "₹1,234.50" -> 1234.5 ; "79000]" -> 79000 ; "S688.00" -> 5688 ; returns null if it is not a number. */
export function parseNum(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let s = raw.replace(/₹|rs\.?|inr|%/gi, "").replace(/[\]\[|)(}{'"`’‘_]/g, "").trim();
  if (!s) return null;
  s = s.split("").map((c) => (/[0-9.,-]/.test(c) ? c : DIGIT_FIX[c] ?? c)).join("");
  // 1,234.50 -> 1234.50 ; 1.234,50 is not used on Indian bills; a lone comma as decimal "12,50" -> 12.50
  // (Indian grouping always ends in a 3-digit group, so ",dd" at the end can only be paise.)
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else if (/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, "0");

/** Expiry "06/28" | "6-28" | "06/2028" | "JUN-28" -> last day of that month "2028-06-30"; anything else -> null. */
export function parseExpiry(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim().replace(/[.\s]/g, "");
  let m: number | null = null;
  let y: number | null = null;
  let r = s.match(/^(\d{1,2})[/-](\d{2}|\d{4})$/);
  if (r) {
    m = Number(r[1]);
    y = Number(r[2]);
  } else if ((r = s.match(/^([A-Za-z]{3})[A-Za-z]*[/-]?(\d{2}|\d{4})$/))) {
    m = MONTHS[r[1].toLowerCase()] ?? null;
    y = Number(r[2]);
  }
  if (!m || y === null || m < 1 || m > 12) return null;
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2045) return null;
  return `${y}-${pad(m)}-${pad(lastDay(y, m))}`;
}

/** Bill date "31/10/26" | "04/12/2026" | "04-12-2026" (Indian day-first) -> "2026-10-31"; else null. */
export function parseBillDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const r = raw.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!r) return null;
  const d = Number(r[1]);
  const m = Number(r[2]);
  let y = Number(r[3]);
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > lastDay(y, m) || y < 2015 || y > 2045) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const GSTIN_RE = /\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]/;

// ---------------------------------------------------------------------------------------------------------------
// Item table header

const HEADER_PATTERNS: [ColKey, RegExp][] = [
  ["sr", /^(sr|sn|s\.?no|sl|sno|no|#)\.?$/],
  ["hsn", /^hsn/],
  ["mfg", /^(mfg|mfr|mfgr|mkt|co|comp|company|mfd)\.?$/],
  ["name", /^(product|products|item|items|description|particulars|name|medicine|goods)$/],
  ["pack", /^(pack|pkg|packing|pck|pak|pkt)\.?$/],
  ["batch", /^(batch|b\.?no|bno|lot)\.?$/],
  ["exp", /^(exp|expiry|exp\.?dt|expdt|exp\.date)\.?$/],
  ["mrp", /^m\.?r\.?p\.?$/],
  ["qty", /^(qty|qnty|quantity|qt)\.?$/],
  ["free", /^(free|sch|scheme|bonus|fr)\.?$/],
  ["rate", /^(rate|ptr|price|pts|n\.?rate|netrate)\.?$/],
  ["disc", /^(dis|disc|discount|cd|dis%|disc%|cd%|d%)\.?%?$/],
  ["gst", /^(gst|gst%|tax|tax%|igst|igst%|gst\.?%)\.?%?$/],
  ["amount", /^(amount|amt|value|amt\.|net|netamt|total)\.?$/],
];

function headerKey(word: string): ColKey | null {
  const w = lower(word);
  if (!w) return null;
  for (const [k, re] of HEADER_PATTERNS) if (re.test(w)) return k;
  return null;
}

/** Header phrases of one line: "Name of Product" is ONE column spanning all three words (its full width matters,
 * because long product names run far to the right under it). Words that match nothing extend the current phrase. */
function headerColumns(line: Line): Column[] {
  const cols: Column[] = [];
  const seen = new Set<ColKey>();
  for (const w of line.words) {
    const k = headerKey(w.text);
    const cur = cols[cols.length - 1];
    if (k && !seen.has(k)) {
      seen.add(k);
      cols.push({ key: k, x0: w.x0, x1: w.x1, left: 0, right: 0 });
    } else if (cur && w.x0 - cur.x1 < (w.y1 - w.y0) * 1.6) {
      cur.x1 = Math.max(cur.x1, w.x1); // "of Product", "No.", a stray "%"
    }
  }
  return cols;
}

/** Finds the item table's header row and the x-range of each column under it. */
export function findHeader(lines: Line[]): { index: number; columns: Column[] } | null {
  let best: { index: number; columns: Column[] } | null = null;
  lines.forEach((line, index) => {
    const cols = headerColumns(line);
    const keys = new Set(cols.map((c) => c.key));
    const hasCore = keys.has("name") && (keys.has("qty") || keys.has("amount")) && (keys.has("rate") || keys.has("amount"));
    if (cols.length >= 4 && hasCore && (!best || cols.length > best.columns.length)) best = { index, columns: cols };
  });
  if (!best) return null;
  const { index, columns } = best as { index: number; columns: Column[] };
  for (let i = 0; i < columns.length; i++) {
    columns[i].left = i === 0 ? -Infinity : (columns[i - 1].x1 + columns[i].x0) / 2;
    columns[i].right = i === columns.length - 1 ? Infinity : (columns[i].x1 + columns[i + 1].x0) / 2;
  }
  return { index, columns };
}

// ---------------------------------------------------------------------------------------------------------------
// Item rows

const TOTALS_RE = /\b(taxable|gross|sub\s?total|grand|net\s?amt|net\s?amount|net\s?payable|bill\s?amount|total\s?amount|cgst|sgst|igst|goods\s?value|class|amount\s?in\s?words|rupees)\b/i;

type RawRow = Partial<Record<ColKey, string>>;

function rowsBelowHeader(lines: Line[], header: { index: number; columns: Column[] }): RawRow[] {
  const rows: RawRow[] = [];
  const colOf = (w: OcrWord) => {
    const cx = (w.x0 + w.x1) / 2;
    return header.columns.find((c) => cx >= c.left && cx < c.right)?.key ?? null;
  };
  for (let i = header.index + 1; i < lines.length; i++) {
    const line = lines[i];
    const text = lineText(line);
    if (TOTALS_RE.test(text)) break;
    if (headerKey(line.words[0]?.text ?? "") && findHeader([line])) continue; // header repeated on page 2
    const cells: RawRow = {};
    let prev: { k: ColKey; w: OcrWord } | null = null;
    for (const w of line.words) {
      let k = colOf(w);
      if (!k) continue;
      // A product name printed wider than its header ("H. Narasimha G. Cap" pushes "Cap" under Pack): a word that
      // starts with a letter and touches the name's last word is still the name. Pack values start with a digit.
      if (prev?.k === "name" && (k === "pack" || k === "mfg") && /^[A-Za-z]/.test(w.text) && w.x0 - prev.w.x1 < (w.y1 - w.y0) * 0.8) k = "name";
      prev = { k, w };
      cells[k] = cells[k] ? `${cells[k]} ${w.text}` : w.text;
    }
    const keys = Object.keys(cells) as ColKey[];
    if (keys.length === 0) continue;
    const onlyName = keys.every((k) => k === "name" || k === "mfg" || k === "pack");
    if (onlyName && rows.length > 0 && cells.name) {
      // a long product name wrapped onto the next line
      rows[rows.length - 1].name = `${rows[rows.length - 1].name ?? ""} ${cells.name}`.trim();
      continue;
    }
    rows.push(cells);
  }
  return rows;
}

const nameClean = (s: string) =>
  s
    .replace(/[|[\]{}“”"`_]+/g, "") // keeps "(SC)" / "3+1*": part of how the supplier names it
    .replace(/^[^A-Za-z0-9]+/, "") // ticks / pen marks before the name
    .replace(/\s{2,}/g, " ")
    .trim();

/** Row maths: qty x rate (- disc) = amount, also accepting amount incl. GST. Tolerance Rs 1 or 1%. */
export function rowMathOk(qty: number, rate: number, disc: number, gst: number | null, amount: number): boolean {
  const base = qty * rate * (1 - disc / 100);
  const tol = Math.max(1, amount * 0.01);
  if (Math.abs(base - amount) <= tol) return true;
  if (gst != null && Math.abs(base * (1 + gst / 100) - amount) <= tol) return true;
  return false;
}

/** OCR often drops the decimal point ("63200" for 632.00): candidates for a value, as read first. */
function numCandidates(raw: string | undefined): number[] {
  const n = parseNum(raw);
  if (n == null) return [];
  const out = [n];
  if (raw && !/[.,]/.test(raw) && n >= 100 && Number.isInteger(n)) out.push(n / 100);
  return out;
}

type ParsedRow = { item: ExtractedBillItem; mathOk: boolean };

function parseRow(r: RawRow): ParsedRow | null {
  const name = nameClean(r.name ?? "");
  if (!/[A-Za-z]{2,}/.test(name)) return null;

  let qtyRaw = r.qty ?? "";
  let freeFromQty: number | null = null;
  const plus = qtyRaw.replace(/\s/g, "").match(/^(\d+)\+(\d+)$/);
  if (plus) {
    qtyRaw = plus[1];
    freeFromQty = Number(plus[2]);
  }
  const disc = parseNum(r.disc) ?? 0;
  const gst = parseNum(r.gst);
  const qtys = numCandidates(qtyRaw).filter((q) => Number.isInteger(q));
  const rates = numCandidates(r.rate);
  const amounts = numCandidates(r.amount);

  // Pick the reading where the row's own maths holds (decimal-point repair only when it makes the row add up).
  let pick: { qty: number; rate: number; amount: number } | null = null;
  outer: for (const q of qtys) for (const rt of rates) for (const a of amounts) {
    if (q > 0 && rowMathOk(q, rt, disc, gst, a)) {
      pick = { qty: q, rate: rt, amount: a };
      break outer;
    }
  }
  const qty = pick?.qty ?? qtys[0] ?? null;
  const rate = pick?.rate ?? rates[0] ?? null;
  if (qty == null || rate == null) return null;

  const mrpCands = numCandidates(r.mrp);
  // MRP is never below the rate; prefer the reading that respects it (decimal-point repair again).
  const mrp = mrpCands.find((m) => m >= rate * 0.95 && m <= rate * 5 + 50) ?? mrpCands[0] ?? null;
  const free = freeFromQty ?? (parseNum(r.free) != null && Number.isInteger(parseNum(r.free)) ? (parseNum(r.free) as number) : 0);
  const batchRaw = clean(r.batch ?? "").replace(/\s+/g, "");

  return {
    mathOk: pick !== null,
    item: {
      rawName: name,
      hsnCode: (r.hsn && /^\d{4,8}$/.test(clean(r.hsn))) ? clean(r.hsn) : null,
      manufacturerCode: r.mfg ? clean(r.mfg) || null : null,
      packText: r.pack ? clean(r.pack) || null : null,
      batchNo: batchRaw && /^[A-Za-z0-9/-]{2,20}$/.test(batchRaw) ? batchRaw : null,
      expiryDate: parseExpiry(r.exp),
      mrp: mrp,
      quantity: qty,
      freeQuantity: free,
      rate,
      discountPercent: disc >= 0 && disc <= 100 ? disc : 0,
      gstPercent: gst != null && gst >= 0 && gst <= 28 ? gst : null,
      lineAmount: pick?.amount ?? amounts[0] ?? null,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Header block (supplier / invoice) and totals

function numberAfter(line: Line, labelRe: RegExp): number | null {
  const ws = line.words;
  for (let i = 0; i < ws.length; i++) {
    if (!labelRe.test(lower(ws[i].text)) || /%/.test(ws[i].text)) continue;
    for (let j = i + 1; j < Math.min(ws.length, i + 4); j++) {
      const t = clean(ws[j].text);
      if (!t || t === ":" || /^rs\.?$/i.test(t)) continue;
      if (/%/.test(t)) break;
      const n = parseNum(t);
      if (n != null && /[.,]\d{2}$/.test(t)) return n; // amounts are printed with paise
      // second word of the label itself ("GRAND TOTAL", "Net Amt.:", "TAXABLE VALUE", "Bill Amount")
      if (/^(total|amt|amount|value|payable|amt\.?:?)$/i.test(t.replace(/[.:]+$/, ""))) continue;
      if (/[A-Za-z]{3,}/.test(t)) break;
    }
  }
  return null;
}

function textAfter(line: Line, labelRe: RegExp, valueRe: RegExp): string | null {
  const ws = line.words;
  for (let i = 0; i < ws.length; i++) {
    const joined2 = lower(`${ws[i].text}${ws[i + 1]?.text ?? ""}`);
    const matched = labelRe.test(lower(ws[i].text)) ? 1 : labelRe.test(joined2) ? 2 : 0;
    if (!matched) continue;
    for (let j = i + matched; j < Math.min(ws.length, i + matched + 3); j++) {
      const t = clean(ws[j].text).replace(/^[:\-]+/, "");
      if (t && valueRe.test(t)) return t;
    }
  }
  return null;
}

const NOT_SUPPLIER_NAME = /(tax\s*invoice|invoice|gst|bill|cash|credit|original|duplicate|copy|billed|to:?$|estimate)/i;

function readHeaderBlock(lines: Line[], headerIndex: number) {
  const top = lines.slice(0, headerIndex >= 0 ? headerIndex : Math.min(lines.length, 15));
  // The buyer's block starts at "To" / "Billed to" / "Buyer": anything at or right of it belongs to the shop.
  let buyerX = Infinity;
  for (const l of top) for (const w of l.words) {
    const t = lower(w.text);
    if (t === "to" || t === "billed" || t === "buyer" || t === "bill to" || t === "consignee") buyerX = Math.min(buyerX, w.x0 - 5);
  }
  const supplierSide = (w: OcrWord) => w.x1 <= buyerX + 1 || buyerX === Infinity;

  // Supplier name: tallest line in the top block on the supplier side that is not a title.
  let supplierName: string | null = null;
  let bestH = 0;
  for (const l of top.slice(0, 8)) {
    const ws = l.words.filter(supplierSide);
    const text = clean(ws.map((w) => w.text).join(" "));
    if (!/[A-Za-z]{3,}/.test(text) || NOT_SUPPLIER_NAME.test(text) || /\d{4,}/.test(text)) continue;
    const h = Math.max(...ws.map((w) => w.y1 - w.y0));
    if (h > bestH * 1.05) {
      bestH = h;
      supplierName = text;
    }
  }

  let supplierGstin: string | null = null;
  let buyerGstin: string | null = null;
  let phone: string | null = null;
  let dl: string | null = null;
  let invoiceNumber: string | null = null;
  let invoiceDate: string | null = null;
  let paymentMode: "cash" | "credit" | "unknown" = "unknown";
  for (const l of top) {
    for (const w of l.words) {
      const g = w.text.toUpperCase().replace(/[^0-9A-Z]/g, "").match(GSTIN_RE)?.[0] ?? null;
      if (g) {
        if (supplierSide(w)) supplierGstin = supplierGstin ?? g;
        else buyerGstin = buyerGstin ?? g;
      }
    }
    const text = lineText(l);
    if (/\bcash\b/i.test(text)) paymentMode = "cash";
    else if (/\bcredit\b/i.test(text) && paymentMode === "unknown") paymentMode = "credit";
    if (!phone) {
      const ws = l.words.filter(supplierSide);
      const st = ws.map((w) => w.text).join(" ");
      const pm = st.match(/(?:ph(?:one)?|mob(?:ile)?|contact|cell|tel)\.?\s*(?:no)?\.?\s*[:\-]*\s*((?:\+?91[\s-]?)?\d[\d\s-]{8,13}\d)/i);
      if (pm) phone = pm[1].replace(/\s+/g, "");
    }
    if (!dl) {
      const st = l.words.filter(supplierSide).map((w) => w.text).join(" ");
      const dm = st.match(/\bd\.?\s?l\.?\s*(?:no)?\.?\s*[:\-]*\s*([0-9A-Z][0-9A-Z/,\- ]{5,60})/i);
      if (dm) dl = dm[1].trim().replace(/[,\s]+$/, "");
    }
    invoiceNumber =
      invoiceNumber ??
      textAfter(l, /^(inv|invoice|bill|inv\.no|invno|invoiceno|billno|inv\.no\.|invoice\s?no)\.?:?$|^(invno|invoiceno|billno)/, /^[A-Za-z0-9][A-Za-z0-9/\-]*\d[A-Za-z0-9/\-]*$/);
    if (!invoiceDate) {
      const ws = l.words;
      for (let i = 0; i < ws.length; i++) {
        const t = lower(ws[i].text);
        const prev = lower(ws[i - 1]?.text ?? "");
        if ((t === "date" || t === "dt" || t === "dated" || t === "date:") && prev !== "due") {
          for (let j = i + 1; j < Math.min(ws.length, i + 3); j++) {
            const d = parseBillDate(clean(ws[j].text).replace(/^:/, ""));
            if (d) {
              invoiceDate = d;
              break;
            }
          }
        }
      }
    }
  }
  return { supplierName, supplierGstin, buyerGstin, phone, dl, invoiceNumber, invoiceDate, paymentMode };
}

function readTotals(lines: Line[], from: number) {
  let strongNet: number | null = null;
  let weakNet: number | null = null;
  let gross: number | null = null;
  let cgst: number | null = null;
  let sgst: number | null = null;
  let igst: number | null = null;
  for (const l of lines.slice(Math.max(0, from))) {
    // "Grand Total" / "Net Amt" / "Bill Amount" beat a bare "Total" (often the GST summary's taxable total).
    strongNet = numberAfter(l, /^(grand|net|payable|amt|bill|netamt|netamount)$/) ?? strongNet;
    weakNet = numberAfter(l, /^total$/) ?? weakNet;
    const g = numberAfter(l, /^(gross|taxable|subtotal|sub|value)$/);
    if (g != null) gross = g;
    cgst = numberAfter(l, /^cgst$/) ?? cgst;
    sgst = numberAfter(l, /^sgst$/) ?? sgst;
    igst = numberAfter(l, /^igst$/) ?? igst;
  }
  // "GRAND TOTAL 5688.00": "grand" is followed by a word, so the value is read after "TOTAL" -> counted as strong below.
  const tax = igst != null ? igst : cgst != null || sgst != null ? round2((cgst ?? 0) + (sgst ?? 0)) : null;
  return { net: strongNet ?? weakNet, gross, tax };
}

// ---------------------------------------------------------------------------------------------------------------
// Is this a bill at all?

const BILL_WORDS = ["invoice", "gst", "gstin", "bill", "qty", "rate", "mrp", "batch", "exp", "amount", "total", "hsn", "cgst", "sgst", "igst", "taxable", "gross", "net", "disc", "pack", "pkg", "product", "free", "tax", "amt", "particulars", "d.l", "dl"];

export function billLikeness(words: OcrWord[]): { score: number; readableWords: number } {
  let score = 0;
  const seen = new Set<string>();
  let readableWords = 0;
  for (const w of words) {
    const t = lower(w.text);
    if (w.conf >= 70 && /[A-Za-z0-9]{2,}/.test(t)) readableWords++;
    const k = BILL_WORDS.find((b) => t === b || t.startsWith(b + "%") || t.startsWith(b + "."));
    if (k && !seen.has(k)) {
      seen.add(k);
      score++;
    }
    if (GSTIN_RE.test(w.text.toUpperCase().replace(/[^0-9A-Z]/g, ""))) score += 2;
  }
  return { score, readableWords };
}

// ---------------------------------------------------------------------------------------------------------------
// Main

/** OCR words of all pages (page 2 words offset below page 1) -> verified bill / not a bill / unclear. */
export function parseBillWords(words: OcrWord[]): BillOcrOutcome {
  const { score, readableWords } = billLikeness(words);
  const lines = groupLines(words);
  const header = findHeader(lines);

  if (!header) {
    // Clearly readable text with (almost) none of the words every bill has -> it is not a bill.
    if (score <= 2 && readableWords >= 25) return { kind: "notABill" };
    return { kind: "unclear", reason: "noItemTable", partial: null };
  }

  const rows = rowsBelowHeader(lines, header).map(parseRow).filter((r): r is ParsedRow => r !== null);
  const head = readHeaderBlock(lines, header.index);
  const lastRowLine = header.index + 1 + rows.length;
  const totals = readTotals(lines, lastRowLine);

  const items = rows.map((r) => r.item);
  const partial: ExtractedBill | null =
    items.length > 0
      ? {
          supplier: { name: head.supplierName, gstin: head.supplierGstin, phone: head.phone, address: null, drugLicenseNo: head.dl },
          billedTo: { name: null, gstin: head.buyerGstin },
          invoice: {
            invoiceNumber: head.invoiceNumber,
            invoiceDate: head.invoiceDate,
            paymentMode: head.paymentMode,
            isGstInclusive: null,
            grossAmount: totals.gross,
            taxAmount: totals.tax,
            netAmount: totals.net,
          },
          items,
        }
      : null;

  if (!partial) return { kind: "unclear", reason: "noRows", partial: null };
  if (rows.some((r) => !r.mathOk)) return { kind: "unclear", reason: "rowMaths", partial };
  if (totals.net == null) return { kind: "unclear", reason: "noTotal", partial };

  // The rows must add up to the printed total: GST already inside the rates, or added on top of them.
  const sum = round2(items.reduce((s, i) => s + (i.lineAmount ?? 0), 0));
  // Round-off on the net (up to Rs 0.99) + paise rounding per row; tight enough that one misread digit fails.
  const tol = Math.min(5, Math.max(1.5, totals.net * 0.001));
  let isGstInclusive: boolean | null = null;
  if (Math.abs(sum - totals.net) <= tol) isGstInclusive = true;
  else if (totals.tax != null && Math.abs(sum + totals.tax - totals.net) <= tol) isGstInclusive = false;
  else if (totals.gross != null && Math.abs(sum - totals.gross) <= 1 && totals.tax != null && Math.abs(totals.gross + totals.tax - totals.net) <= tol) isGstInclusive = false;
  if (isGstInclusive === null) return { kind: "unclear", reason: "totalMismatch", partial };

  partial.invoice.isGstInclusive = isGstInclusive;
  const filled = [head.supplierName, head.invoiceNumber, head.invoiceDate].filter(Boolean).length;
  return { kind: "verified", bill: partial, confidence: round2(0.85 + 0.05 * filled) };
}
