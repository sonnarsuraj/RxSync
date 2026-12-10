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
import { isValidGSTIN } from "@/lib/validators";

export type OcrWord = { text: string; conf: number; x0: number; y0: number; x1: number; y1: number };

export type BillOcrOutcome =
  /** namesDoubtful: every number checked out, but a product name may be cut short or misread (names have no
   * maths to check them) - the route may ask the AI for names only. */
  | { kind: "verified"; bill: ExtractedBill; confidence: number; namesDoubtful: boolean }
  | { kind: "notABill" }
  | { kind: "unclear"; reason: string; partial: ExtractedBill | null };

type Line = { y: number; h: number; words: OcrWord[] };
export type ColKey =
  | "sr" | "hsn" | "mfg" | "name" | "pack" | "batch" | "exp" | "mrp" | "qty" | "free" | "rate" | "disc" | "gst" | "amount"
  | "other"; // a header word OCR garbled ("Tay." for "Qty."): still a column, so its values stay out of the neighbours
export type Column = { key: ColKey; x0: number; x1: number; left: number; right: number };
/** A printed vertical line of the bill's table (found while cleaning the photo), in the same coordinates as words. */
export type VRule = { x: number; y0: number; y1: number };

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const clean = (s: string) => s.replace(/[|[\]{}()“”"'`’‘_]+/g, "").trim();
const lower = (s: string) => clean(s).toLowerCase().replace(/[.:;!,]+$/g, ""); // "Date!" / "Amt.;" are OCR'd "Date:" / "Amt.:"

// ---------------------------------------------------------------------------------------------------------------
// Lines

/** Groups words into text lines by vertical overlap (tolerant of a slightly tilted photo). */
export function groupLines(words: OcrWord[]): Line[] {
  const valid = words.filter((w) => w.text.trim() && w.y1 > w.y0);
  const hs = valid.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const medianH = hs[Math.floor(hs.length / 2)] ?? 0;
  // Pen ticks, signatures and pieces of table rules come back as very tall "words" that would glue 2-3 item rows
  // into one line, so they do not take part in grouping. Real text (incl. the big supplier name) stays under this.
  const isTall = (w: OcrWord) => w.y1 - w.y0 > medianH * (/[A-Za-z0-9]{2,}/.test(w.text) ? 2.6 : 1.8);
  const ws = valid.filter((w) => !isTall(w)).sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  // A real word with a pen tick through it ("DETTOL" ticked off by the owner) is tall too, but it is part of a
  // product name: it is put back afterwards on the line it touches, next to its neighbours.
  const tallWords = valid.filter((w) => isTall(w) && /[A-Za-z]{3,}/.test(w.text));
  const lines: Line[] = [];
  for (const w of ws) {
    const cy = (w.y0 + w.y1) / 2;
    const h = w.y1 - w.y0;
    const tol = Math.min(h, medianH * 1.3) * 0.55;
    let best: Line | null = null;
    for (const l of lines) {
      if (Math.abs(l.y - cy) <= tol && (!best || Math.abs(l.y - cy) < Math.abs(best.y - cy))) best = l;
    }
    if (best) {
      best.words.push(w);
      best.y = best.words.reduce((s, x) => s + (x.y0 + x.y1) / 2, 0) / best.words.length;
      best.h = Math.max(best.h, h);
    } else {
      lines.push({ y: cy, h, words: [w] });
    }
  }
  for (const w of tallWords) {
    let best: { l: Line; gap: number } | null = null;
    for (const l of lines) {
      if (l.y < w.y0 || l.y > w.y1) continue;
      const gap = Math.min(...l.words.map((x) => Math.max(0, x.x0 - w.x1, w.x0 - x.x1)));
      if (gap < medianH * 3 && (!best || gap < best.gap)) best = { l, gap };
    }
    if (best) best.l.words.push(w);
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
  // A piece of the column rule next to a right-aligned number is read as "!" / "|" / "]": "0!" is 0, not 01.
  let s = raw.replace(/₹|rs\.?|inr|%/gi, "").replace(/^[!|[\]{}(]+|[!|[\]{})]+$/g, "").replace(/[\]\[|)(}{'"`’‘_]/g, "").trim();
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

const TO_DIGIT: Record<string, string> = { O: "0", D: "0", Q: "0", I: "1", L: "1", Z: "2", S: "5", B: "8", G: "6", T: "7" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "8": "B", "6": "G", "7": "T" };
const GST_SLABS = [0, 5, 12, 18, 28, 3, 0.25, 1.5, 40];
const GSTIN_SHAPE = "DDLLLLLDDDDLAZA"; // D digit, L letter, A either, Z the fixed 'Z'

/**
 * Finds a GSTIN in an OCR'd word, repairing look-alike characters by position ("27ABJPG5413D121" -> the 14th
 * character is always Z -> "27ABJPG5413D1Z1"). Only returned when the repaired number passes the official
 * GSTIN checksum, so a repair can never invent a different, valid-looking GSTIN by accident.
 */
export function findGstin(raw: string): string | null {
  const s = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  for (let i = 0; i + 15 <= s.length; i++) {
    const fixed = s
      .slice(i, i + 15)
      .split("")
      .map((c, k) => {
        const want = GSTIN_SHAPE[k];
        if (want === "D") return TO_DIGIT[c] ?? c;
        if (want === "L") return TO_LETTER[c] ?? c;
        if (want === "Z") return c === "2" || c === "7" ? "Z" : c;
        return c;
      })
      .join("");
    if (/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(fixed) && isValidGSTIN(fixed)) return fixed;
  }
  return null;
}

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
    const gap = cur ? w.x0 - cur.x1 : Infinity;
    const h = w.y1 - w.y0;
    if (k && !seen.has(k)) {
      seen.add(k);
      cols.push({ key: k, x0: w.x0, x1: w.x1, left: 0, right: 0 });
    } else if (!k && /[A-Za-z]{2,}/.test(w.text) && gap >= h * 0.6) {
      // a word standing apart (not "of" in "Name of Product") that matches no header: an unreadable column name
      cols.push({ key: "other", x0: w.x0, x1: w.x1, left: 0, right: 0 });
    } else if (cur && gap < h * 1.6) {
      cur.x1 = Math.max(cur.x1, w.x1); // "of Product", "No.", a stray "%"
    }
  }
  return cols;
}

/** Finds the item table's header row and the x-range of each column under it. */
export function findHeader(lines: Line[], rules: VRule[] = []): { index: number; columns: Column[] } | null {
  let best: { index: number; columns: Column[] } | null = null;
  lines.forEach((line, index) => {
    const cols = headerColumns(line);
    const known = cols.filter((c) => c.key !== "other");
    const keys = new Set(known.map((c) => c.key));
    const hasCore = keys.has("name") && (keys.has("qty") || keys.has("amount")) && (keys.has("rate") || keys.has("amount"));
    if (known.length >= 4 && hasCore && (!best || known.length > best.columns.filter((c) => c.key !== "other").length)) {
      best = { index, columns: cols };
    }
  });
  if (!best) return null;
  const { index, columns } = best as { index: number; columns: Column[] };
  // Qty is on every bill: if its header was unreadable and exactly one unreadable column sits right of the product
  // name, that is Qty. (Each row's qty x rate = amount check still has to pass, so a wrong guess cannot get through.)
  const nameX = columns.find((c) => c.key === "name")?.x0 ?? -Infinity;
  const others = columns.filter((c) => c.key === "other" && c.x0 > nameX);
  if (!columns.some((c) => c.key === "qty") && others.length === 1) others[0].key = "qty";
  // Borders between columns: the printed column line when the table has one (numbers are right-aligned, so they
  // sit far from a centred header - halfway between two header words would cut through them), else halfway.
  const hl = lines[index];
  const near = rules.filter((r) => r.y0 <= hl.y + hl.h * 4 && r.y1 >= hl.y - hl.h);
  const border = (a: Column, b: Column) => {
    const mid = (a.x1 + b.x0) / 2;
    const slack = hl.h * 0.4;
    let best: number | null = null;
    for (const r of near) {
      if (r.x >= a.x1 - slack && r.x <= b.x0 + slack && (best === null || Math.abs(r.x - mid) < Math.abs(best - mid))) best = r.x;
    }
    return best ?? mid;
  };
  for (let i = 0; i < columns.length; i++) {
    columns[i].left = i === 0 ? -Infinity : border(columns[i - 1], columns[i]);
    columns[i].right = i === columns.length - 1 ? Infinity : border(columns[i], columns[i + 1]);
  }
  return { index, columns };
}

// ---------------------------------------------------------------------------------------------------------------
// Item rows

const TOTALS_RE = /\b(taxable|gross|sub\s?total|grand|net\s?amt|net\s?amount|net\s?payable|bill\s?amount|total\s?amount|cgst|sgst|igst|goods\s?value|class|amount\s?in\s?words|rupees)\b/i;

type RawRow = Partial<Record<ColKey, string>>;
type NameWords = OcrWord[];
const NUMERIC_COLS = new Set<ColKey>(["hsn", "mrp", "qty", "free", "rate", "disc", "gst", "amount"]);
/** Where an item row sits on the page (for the cell re-read in read.ts). */
export type RowBand = { y0: number; y1: number; cells: ColKey[] };

/** Item rows under the header, their bands, and the line index where the table ends (totals are read from there). */
function rowsBelowHeader(
  lines: Line[],
  header: { index: number; columns: Column[] },
): { rows: RawRow[]; bands: RowBand[]; names: NameWords[]; end: number } {
  const rows: RawRow[] = [];
  const names: NameWords[] = []; // the product-name words of each row (for the "is this name complete?" check)
  const bands: RowBand[] = [];
  let end = lines.length;
  const colOf = (w: OcrWord) => {
    const cx = (w.x0 + w.x1) / 2;
    return header.columns.find((c) => cx >= c.left && cx < c.right)?.key ?? null;
  };
  for (let i = header.index + 1; i < lines.length; i++) {
    const line = lines[i];
    const text = lineText(line);
    if (TOTALS_RE.test(text)) {
      end = i;
      break;
    }
    if (headerKey(line.words[0]?.text ?? "") && findHeader([line])) continue; // header repeated on page 2
    const cells: RawRow = {};
    let prev: { k: ColKey; w: OcrWord } | null = null;
    const boxes: OcrWord[] = [];
    const nameWords: OcrWord[] = [];
    for (const w of line.words) {
      if (!/[A-Za-z0-9]/.test(w.text)) continue; // ".", "|", "[}": bits of rules / pen, not values
      let k = colOf(w);
      if (!k) continue;
      // a value in a number column has at least one real digit ("i" / "ji" there is a pen-marked digit: leave the
      // cell empty for the cell re-read rather than read it as 1)
      if (NUMERIC_COLS.has(k) && !/\d/.test(w.text)) continue;
      // A product name printed wider than its header ("H. Narasimha G. Cap" pushes "Cap" under Pack): a word that
      // starts with a letter and touches the name's last word is still the name. Pack values start with a digit.
      if (prev?.k === "name" && (k === "pack" || k === "mfg") && /^[A-Za-z]/.test(w.text) && w.x0 - prev.w.x1 < (w.y1 - w.y0) * 0.8) k = "name";
      prev = { k, w };
      cells[k] = cells[k] ? `${cells[k]} ${w.text}` : w.text;
      if (k === "name") nameWords.push(w);
      if (k !== "name" && /\d/.test(w.text)) boxes.push(w); // numbers give the true row height (names may be ticked)
    }
    const keys = Object.keys(cells) as ColKey[];
    if (keys.length === 0) continue;
    // Typical (median) text height around the median centre: one stray tall mark must not widen the band into the
    // next row, or the cell re-read would see two rows' digits at once.
    const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const cy = boxes.length ? med(boxes.map((w) => (w.y0 + w.y1) / 2)) : line.y;
    const bh = boxes.length ? med(boxes.map((w) => w.y1 - w.y0)) : line.h;
    const y0 = cy - bh / 2;
    const y1 = cy + bh / 2;
    const last = rows[rows.length - 1];
    const lastBand = bands[bands.length - 1];
    // A wrapped product name: only name words. A line that also has MFG / Pack is the next product (its numbers
    // may follow on the line below in a tilted photo).
    const onlyName = keys.every((k) => k === "name");
    if (onlyName && last && cells.name) {
      // a long product name wrapped onto the next line
      last.name = `${last.name ?? ""} ${cells.name}`.trim();
      names[names.length - 1].push(...nameWords);
      continue;
    }
    // A tilted photo splits one printed row over two text lines (left half a little higher than the right half).
    // Two lines right above each other, where one has no product name and they share no column, are one row.
    if (
      last &&
      (!cells.name || !last.name) &&
      keys.every((k) => !last[k]) &&
      y0 - lastBand.y1 < line.h * 0.8
    ) {
      Object.assign(last, cells);
      names[names.length - 1].push(...nameWords);
      lastBand.y1 = Math.max(lastBand.y1, y1);
      lastBand.cells.push(...keys);
      continue;
    }
    rows.push(cells);
    names.push(nameWords);
    bands.push({ y0, y1, cells: keys });
  }
  return { rows, bands, names, end };
}

/**
 * The item table's column x-ranges and each row's y-band, so read.ts can re-read single cells that the whole-page
 * pass missed (lone digits like a Qty of "6" are often skipped by OCR). null when there is no item table.
 */
export function locateTable(words: OcrWord[], rules: VRule[] = []): { columns: Column[]; bands: RowBand[] } | null {
  const lines = groupLines(words);
  const header = findHeader(lines, rules);
  if (!header) return null;
  const { bands, rows } = rowsBelowHeader(lines, header);
  // only real item rows (with a product name), not stray marks
  return { columns: header.columns, bands: bands.filter((_, i) => /[A-Za-z]{2,}/.test(rows[i].name ?? "")) };
}

const nameClean = (s: string) =>
  s
    .replace(/[|[\]{}“”"`_]+/g, "") // keeps "(SC)" / "3+1*": part of how the supplier names it
    .replace(/^[^A-Za-z0-9]+/, "") // ticks / pen marks before the name
    .replace(/\s{2,}/g, " ")
    .trim();

/**
 * Row maths: qty x rate (- disc) = amount. Only paise rounding is forgiven (rate printed to 2 decimals, so up to
 * half a paisa per unit), so a rate misread by even Rs 1 fails. A bill whose amount column adds GST on top of the
 * rate does not pass: the app could not tell whether that rate includes GST, so such bills go to the AI.
 */
export function rowMathOk(qty: number, rate: number, disc: number, amount: number): boolean {
  const base = qty * rate * (1 - disc / 100);
  return Math.abs(base - amount) <= Math.max(0.05, qty * 0.006 + amount * 0.0005);
}

/** OCR often drops the decimal point ("63200" for 632.00): candidates for a value, as read first. */
function numCandidates(raw: string | undefined): number[] {
  if (!raw) return [];
  // A cell can catch a stray piece of its neighbour ("0 38.12": the Free column's 0 next to the rate), or one
  // number split in two ("5 688.00"): try the whole cell and each piece; the row maths decides which is right.
  const tokens = raw.split(/\s+/).filter(Boolean);
  const texts = tokens.length > 1 ? [tokens.join(""), ...tokens] : tokens;
  const out: number[] = [];
  for (const t of texts) {
    const n = parseNum(t);
    if (n == null) continue;
    if (!out.includes(n)) out.push(n);
    if (!/[.,]/.test(t) && n >= 100 && Number.isInteger(n) && !out.includes(n / 100)) out.push(n / 100);
  }
  return out;
}

/** A small percentage cell (Disc / GST): the piece that is a plausible percentage, else null. */
function pctCell(raw: string | undefined, max: number): number | null {
  if (!raw) return null;
  for (const t of raw.split(/\s+/)) {
    const n = parseNum(t);
    if (n != null && n >= 0 && n <= max) return n;
  }
  return null;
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
  const disc = pctCell(r.disc, 100) ?? 0;
  const gst = pctCell(r.gst, 28);
  const qtys = numCandidates(qtyRaw).filter((q) => Number.isInteger(q));
  const rates = numCandidates(r.rate);
  const amounts = numCandidates(r.amount);

  // Pick the reading where the row's own maths holds (decimal-point repair only when it makes the row add up).
  let pick: { qty: number; rate: number; amount: number } | null = null;
  outer: for (const q of qtys) for (const rt of rates) for (const a of amounts) {
    if (q > 0 && rowMathOk(q, rt, disc, a)) {
      pick = { qty: q, rate: rt, amount: a };
      break outer;
    }
  }
  // Qty is one lone digit, the most-missed cell on a photo (and pen ticks land on it). When the rate and the amount
  // were both read and divide to an exact whole number (212.64 / 35.44 = 6.000), that number is the quantity: a
  // misread rate or amount would almost never still divide exactly.
  if (!pick) {
    derive: for (const rt of rates) for (const a of amounts) {
      const unit = rt * (1 - disc / 100);
      if (unit <= 0) continue;
      const q = Math.round(a / unit);
      if (q >= 1 && q <= 10000 && Math.abs(q * unit - a) <= 0.01 + q * 0.005) {
        pick = { qty: q, rate: rt, amount: a };
        break derive;
      }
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
    while (ws.length && !/[A-Za-z]{2,}/.test(ws[0].text)) ws.shift(); // "+ 3 SADHANA AGENCIES": stray marks first
    const text = clean(ws.map((w) => w.text).join(" "));
    if (!/[A-Za-z]{3,}/.test(text) || NOT_SUPPLIER_NAME.test(text) || /\d{4,}/.test(text)) continue;
    // median, not max: one tall stray mark must not make an address line look like the big printed name
    const hs = ws.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
    const h = hs[Math.floor(hs.length / 2)];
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
      const g = findGstin(w.text);
      if (g) {
        if (supplierSide(w)) supplierGstin = supplierGstin ?? g;
        else buyerGstin = buyerGstin ?? g;
      }
    }
    const text = lineText(l);
    const isCash = /\bcash\b/i.test(text);
    const isCredit = /\bcredit\b/i.test(text);
    // A printed "CASH / CREDIT" label names both: that says nothing about this bill.
    if (isCash && !isCredit) paymentMode = "cash";
    else if (isCredit && !isCash && paymentMode === "unknown") paymentMode = "credit";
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

type TotalGroup = "net" | "total" | "gross" | "cgst" | "sgst" | "igst";
const LABEL_START: [TotalGroup, RegExp][] = [
  ["net", /^(grand|net|payable|amt|bill|netamt|netamount|netpayable|billamount)$/],
  ["total", /^total$/],
  ["gross", /^(gross|taxable|subtotal|sub|value)$/],
  ["cgst", /^cgst$/],
  ["sgst", /^sgst$/],
  ["igst", /^igst$/],
];
const LABEL_TAIL = /^(total|amt|amount|value|payable|rs)$/; // 2nd word of "GRAND TOTAL", "Net Amt.:", "TAXABLE VALUE"

/**
 * Bill totals below the item table. Each label takes the nearest amount to its right on (about) the same height -
 * not just the same text line: a bent or tilted photo puts "Net Amt.:" and its 2427.00 a little apart, and a
 * line can hold two pairs ("SGST 96.50   Gross 2234.08"). Closest pairs are matched first, each amount once.
 */
function readTotals(lines: Line[], from: number) {
  const region = lines.slice(Math.max(0, from));
  type Label = { group: TotalGroup; x1: number; cy: number; h: number; value: number | null };
  const labels: Label[] = [];
  const amounts: { w: OcrWord; n: number; used: boolean }[] = [];
  for (const l of region) {
    const ws = l.words;
    for (let i = 0; i < ws.length; i++) {
      const t = lower(ws[i].text);
      const t0 = clean(ws[i].text);
      if (/[.,]\d{2}$/.test(t0) && !/%/.test(t0)) {
        const n = parseNum(t0);
        if (n != null) amounts.push({ w: ws[i], n, used: false });
        continue;
      }
      if (/%/.test(ws[i].text)) continue; // "SGST%" heads a rate column, not an amount
      const g = LABEL_START.find(([, re]) => re.test(t))?.[0];
      if (!g) continue;
      let x1 = ws[i].x1;
      while (i + 1 < ws.length && (LABEL_TAIL.test(lower(ws[i + 1].text)) || /^[:;.]+$/.test(ws[i + 1].text))) x1 = ws[++i].x1;
      labels.push({ group: g, x1, cy: (ws[i].y0 + ws[i].y1) / 2, h: ws[i].y1 - ws[i].y0, value: null });
    }
  }
  const pairs: { li: number; ai: number; score: number }[] = [];
  labels.forEach((lb, li) =>
    amounts.forEach((am, ai) => {
      const dx = am.w.x0 - lb.x1;
      const dy = Math.abs((am.w.y0 + am.w.y1) / 2 - lb.cy);
      if (dx >= -2 && dx <= lb.h * 40 && dy <= lb.h * 1.2) pairs.push({ li, ai, score: dx + dy * 8 });
    }),
  );
  pairs.sort((x, y) => x.score - y.score);
  for (const pr of pairs) {
    const lb = labels[pr.li];
    const am = amounts[pr.ai];
    if (lb.value != null || am.used) continue;
    lb.value = am.n;
    am.used = true;
  }
  // the lowest label of each kind that found an amount wins (the final "Net" is printed last)
  const pick = (g: TotalGroup) => {
    let best: Label | null = null;
    for (const lb of labels) if (lb.group === g && lb.value != null && (!best || lb.cy > best.cy)) best = lb;
    return best?.value ?? null;
  };
  const cgst = pick("cgst");
  const sgst = pick("sgst");
  const igst = pick("igst");
  const tax = igst != null ? igst : cgst != null || sgst != null ? round2((cgst ?? 0) + (sgst ?? 0)) : null;
  // "Grand Total" / "Net Amt" / "Bill Amount" beat a bare "Total" (often the GST summary's taxable total).
  return { net: pick("net") ?? pick("total"), gross: pick("gross"), tax };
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
    if (findGstin(w.text)) score += 2;
  }
  return { score, readableWords };
}

// ---------------------------------------------------------------------------------------------------------------
// Main

/** OCR words of all pages (page 2 words offset below page 1) -> verified bill / not a bill / unclear. */
export function parseBillWords(words: OcrWord[], rules: VRule[] = []): BillOcrOutcome {
  const { score, readableWords } = billLikeness(words);
  const lines = groupLines(words);
  const header = findHeader(lines, rules);

  if (!header) {
    // Clearly readable text with (almost) none of the words every bill has -> it is not a bill.
    if (score <= 2 && readableWords >= 25) return { kind: "notABill" };
    return { kind: "unclear", reason: "noItemTable", partial: null };
  }

  const table = rowsBelowHeader(lines, header);
  const parsed = table.rows.map((r, i) => ({ row: parseRow(r), words: table.names[i] }));
  const kept = parsed.filter((x): x is { row: ParsedRow; words: NameWords } => x.row !== null);
  const rows = kept.map((x) => x.row);
  const head = readHeaderBlock(lines, header.index);
  const totals = readTotals(lines, table.end);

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

  // Each row's GST % must explain the tax printed on the bill (a 5 read as 18 changes the stock's GST).
  if (totals.tax == null) return { kind: "unclear", reason: "noTax", partial };
  const taxOf = (a: number, g: number) => (isGstInclusive ? a - a / (1 + g / 100) : (a * g) / 100);
  const missing = items.filter((i) => i.gstPercent == null);
  if (missing.length > 1) return { kind: "unclear", reason: "noGst", partial };
  if (missing.length === 1) {
    // One row's GST % unreadable: the printed tax minus the other rows' tax must be a real GST slab for that row.
    const known = items.reduce((s, i) => s + (i.gstPercent == null ? 0 : taxOf(i.lineAmount ?? 0, i.gstPercent)), 0);
    const a = missing[0].lineAmount ?? 0;
    const slab = GST_SLABS.find((g) => Math.abs(known + taxOf(a, g) - totals.tax!) <= Math.max(1, totals.tax! * 0.005));
    if (slab === undefined || a <= 0) return { kind: "unclear", reason: "noGst", partial };
    missing[0].gstPercent = slab;
  }
  const rowTax = items.reduce((s, i) => {
    const a = i.lineAmount ?? 0;
    const g = i.gstPercent ?? 0;
    return s + (isGstInclusive ? a - a / (1 + g / 100) : (a * g) / 100);
  }, 0);
  if (Math.abs(rowTax - totals.tax) > Math.max(1, totals.tax * 0.005)) return { kind: "unclear", reason: "gstMismatch", partial };

  partial.invoice.isGstInclusive = isGstInclusive;
  const filled = [head.supplierName, head.invoiceNumber, head.invoiceDate].filter(Boolean).length;
  return {
    kind: "verified",
    bill: partial,
    confidence: round2(0.85 + 0.05 * filled),
    namesDoubtful: namesLookDoubtful(kept.map((x) => x.words)),
  };
}

/**
 * Product names cannot be checked with maths, so look for the signs of a bad read: a name that starts well to the
 * right of the others (its first word was lost, e.g. under a pen tick), letters the engine was unsure of, or
 * "KeHiNOOR"-style case mixing that printed bills never use.
 */
export function namesLookDoubtful(rows: OcrWord[][]): boolean {
  const withWords = rows.filter((ws) => ws.length > 0);
  if (withWords.length !== rows.length) return true;
  const starts = withWords.map((ws) => Math.min(...ws.map((w) => w.x0)));
  const hs = withWords.flat().map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const h = hs[Math.floor(hs.length / 2)] ?? 0;
  const ref = Math.min(...starts);
  if (starts.some((x) => x - ref > h * 1.5)) return true;
  for (const w of withWords.flat()) {
    if (w.conf < 70) return true;
    if (/[a-z][A-Z]|[A-Z][a-z]+[A-Z]/.test(w.text.replace(/[^A-Za-z]/g, "")) && /[A-Z]{2}/.test(w.text)) return true;
  }
  return false;
}

/**
 * Free read checked every number but some names look doubtful: take the names (and any text field the free read
 * left blank) from the AI's read of the same bill - but ONLY when the AI saw the very same rows (same count, same
 * line amounts in the same order). The checked numbers always stay the free read's. null = rows do not line up.
 */
export function mergeAiNames(ocr: ExtractedBill, ai: ExtractedBill): ExtractedBill | null {
  if (ai.items.length !== ocr.items.length) return null;
  const aligned = ocr.items.every((it, i) => {
    const a = ai.items[i].lineAmount;
    return a != null && it.lineAmount != null && Math.abs(a - it.lineAmount) <= 0.02;
  });
  if (!aligned) return null;
  return {
    supplier: {
      name: ai.supplier.name || ocr.supplier.name,
      gstin: ocr.supplier.gstin ?? ai.supplier.gstin ?? null, // ours passed the GSTIN checksum
      phone: ocr.supplier.phone ?? ai.supplier.phone ?? null,
      address: ai.supplier.address ?? ocr.supplier.address ?? null,
      drugLicenseNo: ocr.supplier.drugLicenseNo ?? ai.supplier.drugLicenseNo ?? null,
    },
    billedTo: { name: ai.billedTo?.name ?? null, gstin: ocr.billedTo?.gstin ?? ai.billedTo?.gstin ?? null },
    invoice: {
      ...ocr.invoice,
      invoiceNumber: ocr.invoice.invoiceNumber ?? ai.invoice.invoiceNumber ?? null,
      invoiceDate: ocr.invoice.invoiceDate ?? ai.invoice.invoiceDate ?? null,
      paymentMode: ocr.invoice.paymentMode !== "unknown" ? ocr.invoice.paymentMode : ai.invoice.paymentMode,
    },
    items: ocr.items.map((it, i) => {
      const a = ai.items[i];
      return {
        ...it,
        rawName: a.rawName?.trim() || it.rawName,
        hsnCode: it.hsnCode ?? a.hsnCode ?? null,
        manufacturerCode: it.manufacturerCode ?? a.manufacturerCode ?? null,
        packText: it.packText ?? a.packText ?? null,
        batchNo: it.batchNo ?? a.batchNo ?? null,
        expiryDate: it.expiryDate ?? a.expiryDate ?? null,
      };
    }),
  };
}

/** Exposed for scripts/test-bill-ocr.cjs and offline debugging only. */
export const _internal = { rowsBelowHeader, parseRow, readTotals };
