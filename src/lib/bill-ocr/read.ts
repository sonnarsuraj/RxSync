/**
 * Free bill reading, step 1 of 2 (server only): photo -> cleaned black/white image -> Tesseract words -> parse.ts.
 *
 * Costs nothing per scan (no API). Phone photos of thermal / dot-matrix bills are hard for Tesseract, so the image is
 * cleaned first (the spike that tuned this is described in brain.md):
 *  - EXIF-rotate, grayscale, stretch contrast;
 *  - adaptive threshold (each pixel vs the mean of its neighbourhood) - survives shadows and uneven light;
 *  - erase long straight lines (table borders) - they otherwise glue digits together;
 *  - upscale to ~3000px wide - small bill print needs it.
 * Tesseract runs in "sparse text" mode (PSM 11) so every word keeps its own position; parse.ts rebuilds the table.
 *
 * Never throws: any failure (timeout, bad image, engine error) comes back as "unclear", and the route then falls
 * back to Gemini (or tells the owner to take a clearer photo).
 */
import path from "node:path";
import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";
import {
  locateTable,
  parseBillWords,
  type BillOcrOutcome,
  type ColKey,
  type Column,
  type OcrWord,
  type RowBand,
  type VRule,
} from "./parse";

const LANG_PATH = path.join(process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");
const TARGET_WIDTH = 3000;
const MAX_PIXELS = 3000 * 4300; // a very long bill is scaled down instead of blowing the time budget
const MIN_SOURCE_WIDTH = 500; // smaller than this cannot hold readable bill print
const MIN_WORD_CONF = 25;

// Two engines per server instance (loading the English model takes ~1-2 s; reused by later scans on a warm
// instance). Each keeps its own fixed settings, so two scans at once can never switch each other's mode:
//  - "page": whole page, sparse text (PSM 11), every word with its position;
//  - "cell": one table cell, single line (PSM 7), digits only - for lone numbers the page pass skips.
type EngineKind = "page" | "cell";
const engines: Record<EngineKind, Promise<Worker> | null> = { page: null, cell: null };
const ENGINE_PARAMS: Record<EngineKind, Record<string, string>> = {
  page: { tessedit_pageseg_mode: "11", preserve_interword_spaces: "1" },
  cell: { tessedit_pageseg_mode: "7", tessedit_char_whitelist: "0123456789.+" },
};

function getWorker(kind: EngineKind): Promise<Worker> {
  let p = engines[kind];
  if (!p) {
    p = (async () => {
      const w = await createWorker("eng", 1, { langPath: LANG_PATH, gzip: true, cacheMethod: "none" });
      await w.setParameters(ENGINE_PARAMS[kind] as never);
      return w;
    })();
    engines[kind] = p;
    const mine = p;
    mine.catch(() => {
      if (engines[kind] === mine) engines[kind] = null; // never drop a newer engine started meanwhile
    });
  }
  return p;
}

/** Drops an engine (after a timeout or crash) so the next scan starts a fresh one. Never waits for it: a stuck
 * engine must not hold the owner's request open. */
function resetWorker(kind: EngineKind) {
  const p = engines[kind];
  engines[kind] = null;
  if (p) void p.then((w) => w.terminate()).catch(() => undefined);
}

/** Joins the per-pixel-column pieces of each printed column rule into one border line (x = its middle). */
function mergeRules(segs: VRule[], H: number): VRule[] {
  const out: { xs: number; n: number; xLast: number; y0: number; y1: number }[] = [];
  const gapMax = H * 0.05;
  for (const sg of segs) {
    const hit = out.find((r) => Math.abs(r.xLast - sg.x) <= 4 && sg.y0 <= r.y1 + gapMax && sg.y1 >= r.y0 - gapMax);
    if (hit) {
      hit.xs += sg.x;
      hit.n++;
      hit.xLast = sg.x;
      hit.y0 = Math.min(hit.y0, sg.y0);
      hit.y1 = Math.max(hit.y1, sg.y1);
    } else out.push({ xs: sg.x, n: 1, xLast: sg.x, y0: sg.y0, y1: sg.y1 });
  }
  return out.map((r) => ({ x: r.xs / r.n, y0: r.y0, y1: r.y1 }));
}

/**
 * Colour -> gray, dropping the owner's blue-pen marks (ticks over item names, "paid" notes, signatures): they sit
 * on top of printed words and hide them from OCR. Only done when blue is a small share of all the ink - a bill
 * PRINTED in blue (carbon copy, blue ribbon) is left exactly as it is.
 */
function toGrayWithoutPen(px: Buffer, n: number, channels: number): Uint8Array {
  const gray = new Uint8Array(n);
  if (channels < 3) {
    for (let i = 0; i < n; i++) gray[i] = px[i * channels];
    return gray;
  }
  const blue = new Uint8Array(n);
  let blueInk = 0;
  let darkInk = 0;
  for (let i = 0; i < n; i++) {
    const r = px[i * channels];
    const g = px[i * channels + 1];
    const b = px[i * channels + 2];
    const y = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = y;
    if (b - r > 45 && b - g > 25) {
      blue[i] = 1;
      if (y < 170) blueInk++;
    } else if (y < 110) darkInk++;
  }
  if (blueInk > 0 && blueInk < darkInk * 0.25) for (let i = 0; i < n; i++) if (blue[i]) gray[i] = 255;
  return gray;
}

/** Photo -> clean black-on-white PNG for OCR. Returns null when the photo is too small to be a readable bill. */
export async function prepareBillImage(
  input: Buffer,
): Promise<{ png: Buffer; width: number; height: number; rules: VRule[] } | null> {
  const rotated = sharp(input, { failOn: "none" }).rotate();
  const meta = await rotated.clone().metadata();
  // .rotate() applies EXIF orientation: 5-8 swap width and height
  const swap = (meta.orientation ?? 1) >= 5;
  const srcW = (swap ? meta.height : meta.width) ?? 0;
  const srcH = (swap ? meta.width : meta.height) ?? 0;
  if (srcW < MIN_SOURCE_WIDTH || srcH < 300) return null;

  let width = TARGET_WIDTH;
  let height = Math.round((srcH * width) / srcW);
  if (width * height > MAX_PIXELS) {
    const f = Math.sqrt(MAX_PIXELS / (width * height));
    width = Math.round(width * f);
    height = Math.round(height * f);
  }
  const { data: rgb, info } = await rotated
    .normalize()
    .resize({ width, height, fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const data = toGrayWithoutPen(rgb, W * H, info.channels);
  const ch = 1;

  // Integral image -> local mean in O(1) per pixel.
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += data[(y * W + x) * ch];
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row;
    }
  }
  const r = Math.max(15, Math.round(W / 80));
  const bin = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(W, x + r + 1);
      const sum = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      bin[y * W + x] = data[(y * W + x) * ch] < mean - 12 ? 1 : 0;
    }
  }

  // Erase table rules: dark runs longer than any character could be.
  // Letters are ~1-1.5% of the width tall at this size; anything 2.5x longer is a rule (or a piece of one: a photo
  // breaks long lines into short segments, and a stub left touching a lone digit hides that digit from OCR).
  const minH = Math.round(W / 30);
  const minV = Math.round(W / 40);
  const erase = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let s = -1;
    for (let x = 0; x <= W; x++) {
      const d = x < W && bin[y * W + x] === 1;
      if (d && s < 0) s = x;
      if (!d && s >= 0) {
        if (x - s >= minH) for (let k = s; k < x; k++) erase[y * W + k] = 1;
        s = -1;
      }
    }
  }
  for (let x = 0; x < W; x++) {
    let s = -1;
    for (let y = 0; y <= H; y++) {
      const d = y < H && bin[y * W + x] === 1;
      if (d && s < 0) s = y;
      if (!d && s >= 0) {
        if (y - s >= minV) for (let k = s; k < y; k++) erase[k * W + x] = 1;
        s = -1;
      }
    }
  }
  // Column borders for parse.ts. A photo is never perfectly straight, so a printed column line drifts sideways a
  // pixel every few dozen rows: x-1..x+1 are looked at together to keep it one long run. Only used to FIND the
  // lines (long runs only) - erasing stays the strict 1-pixel test above, so letters next to a line are untouched.
  const segs: VRule[] = [];
  for (let x = 1; x < W - 1; x++) {
    let s = -1;
    for (let y = 0; y <= H; y++) {
      const d = y < H && (bin[y * W + x] === 1 || bin[y * W + x - 1] === 1 || bin[y * W + x + 1] === 1);
      if (d && s < 0) s = y;
      if (!d && s >= 0) {
        if (y - s >= minV * 2) segs.push({ x, y0: s, y1: y });
        s = -1;
      }
    }
  }
  const rules = mergeRules(segs, H);
  const out = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) out[i] = bin[i] === 1 && erase[i] === 0 ? 0 : 255;
  const png = await sharp(out, { raw: { width: W, height: H, channels: 1 } }).png({ compressionLevel: 1 }).toBuffer();
  return { png, width: W, height: H, rules };
}

class Timeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Timeout()), Math.max(1, ms));
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

type TessWord = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
type TessBlock = { paragraphs: { lines: { words: TessWord[] }[] }[] };

/**
 * Reads bill photos (pages of ONE bill, in order) for free. PDFs are not read here (a scanned PDF has no text we can
 * trust without a renderer) - they come back "unclear" so the route uses the AI fallback.
 */
export async function readBillWithOcr(
  files: { mimeType: string; data: Buffer }[],
  budgetMs = 25_000,
): Promise<BillOcrOutcome> {
  const deadline = Date.now() + budgetMs;
  if (files.some((f) => f.mimeType === "application/pdf")) return { kind: "unclear", reason: "pdf", partial: null };

  let words: OcrWord[] = [];
  const rules: VRule[] = [];
  const pages: Page[] = [];
  let yOffset = 0;
  let engineBusy = false; // only an engine-side failure needs a fresh engine
  try {
    for (const f of files) {
      const img = await withTimeout(prepareBillImage(f.data), deadline - Date.now());
      if (!img) return { kind: "unclear", reason: "lowRes", partial: null };
      pages.push({ ...img, yOffset });
      for (const r of img.rules) rules.push({ x: r.x, y0: r.y0 + yOffset, y1: r.y1 + yOffset });
      engineBusy = true;
      const worker = await withTimeout(getWorker("page"), deadline - Date.now());
      const { data } = await withTimeout(worker.recognize(img.png, {}, { blocks: true, text: false }), deadline - Date.now());
      for (const b of (data.blocks ?? []) as unknown as TessBlock[]) {
        for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
          if (!w.text.trim() || w.confidence < MIN_WORD_CONF) continue;
          words.push({ text: w.text, conf: w.confidence, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0 + yOffset, y1: w.bbox.y1 + yOffset });
        }
      }
      engineBusy = false;
      yOffset += img.height + 200; // next page continues below, never on the same text line
    }
  } catch (e) {
    // The engine may be stuck mid-page after a timeout; a fresh one is cheaper than a hung instance.
    if (engineBusy) resetWorker("page");
    return { kind: "unclear", reason: e instanceof Timeout ? "timeout" : "ocrError", partial: null };
  }

  // Second pass: numbers the page pass missed or garbled, read cell by cell. Only fills the bill in more; the
  // result still has to pass every check in parse.ts, so a bad cell read can only make it "unclear", never wrong.
  const table = locateTable(words, rules);
  if (table) {
    try {
      words = await withTimeout(rereadCells(words, pages, table), deadline - Date.now());
    } catch {
      resetWorker("cell");
    }
  }
  return parseBillWords(words, rules);
}

type Page = { png: Buffer; width: number; height: number; yOffset: number; rules: VRule[] };

// Lone digits (Qty 6, Free 0) are what the page pass drops most, so those two are always re-read; the money
// columns only when the page pass left them empty.
const ALWAYS_REREAD: ColKey[] = ["qty", "free"];
const REREAD_IF_EMPTY: ColKey[] = ["rate", "amount", "mrp", "gst", "disc"];
const MAX_CELLS = 160;

async function rereadCells(words: OcrWord[], pages: Page[], table: { columns: Column[]; bands: RowBand[] }): Promise<OcrWord[]> {
  const worker = await getWorker("cell");
  let out = words;
  let done = 0;
  for (const band of table.bands) {
    const page = pages.find((p) => band.y0 >= p.yOffset && band.y0 < p.yOffset + p.height);
    if (!page) continue;
    const h = band.y1 - band.y0;
    const top = Math.max(0, Math.round(band.y0 - page.yOffset - h * 0.3));
    const bottom = Math.min(page.height, Math.round(band.y1 - page.yOffset + h * 0.3));
    for (const col of table.columns) {
      if (!ALWAYS_REREAD.includes(col.key) && !(REREAD_IF_EMPTY.includes(col.key) && !band.cells.includes(col.key))) continue;
      if (done++ >= MAX_CELLS) return out;
      const left = Math.max(0, Math.round(Number.isFinite(col.left) ? col.left : col.x0 - (col.x1 - col.x0)));
      const right = Math.min(page.width, Math.round(Number.isFinite(col.right) ? col.right : col.x1 + (col.x1 - col.x0)));
      if (right - left < 8 || bottom - top < 8) continue;
      const crop = await sharp(page.png)
        .extract({ left, top, width: right - left, height: bottom - top })
        .extend({ top: 16, bottom: 16, left: 16, right: 16, background: { r: 255, g: 255, b: 255 } })
        .png()
        .toBuffer();
      const { data } = await worker.recognize(crop);
      const text = data.text.replace(/\s+/g, "");
      if (!/^\d[\d.+]*$/.test(text) || data.confidence < 40) continue; // empty / unsure: keep what the page pass had
      const y0 = band.y0;
      const y1 = band.y1;
      // replace whatever the page pass put in this cell with the cell reading
      out = out.filter((w) => {
        const cx = (w.x0 + w.x1) / 2;
        const cy = (w.y0 + w.y1) / 2;
        return !(cx >= left && cx < right && cy >= y0 && cy <= y1);
      });
      out.push({ text, conf: data.confidence, x0: left + 2, x1: right - 2, y0, y1 });
    }
  }
  return out;
}
