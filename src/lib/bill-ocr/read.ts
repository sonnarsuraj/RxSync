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
import { parseBillWords, type BillOcrOutcome, type OcrWord } from "./parse";

const LANG_PATH = path.join(process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");
const TARGET_WIDTH = 3000;
const MAX_PIXELS = 3000 * 4300; // a very long bill is scaled down instead of blowing the time budget
const MIN_SOURCE_WIDTH = 500; // smaller than this cannot hold readable bill print
const MIN_WORD_CONF = 25;

// One engine per server instance: loading the English model takes ~1-2 s, reused by later scans on a warm instance.
let workerPromise: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const w = await createWorker("eng", 1, { langPath: LANG_PATH, gzip: true, cacheMethod: "none" });
      await w.setParameters({ tessedit_pageseg_mode: "11" as never, preserve_interword_spaces: "1" });
      return w;
    })();
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

/** Drops the engine (after a timeout or crash) so the next scan starts a fresh one. */
async function resetWorker() {
  const p = workerPromise;
  workerPromise = null;
  if (p) await p.then((w) => w.terminate()).catch(() => undefined);
}

/** Photo -> clean black-on-white PNG for OCR. Returns null when the photo is too small to be a readable bill. */
export async function prepareBillImage(input: Buffer): Promise<{ png: Buffer; width: number; height: number } | null> {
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
  const { data, info } = await rotated
    .grayscale()
    .normalize()
    .resize({ width, height, fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const ch = info.channels; // 1 after grayscale, but stay safe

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
  const minH = Math.round(W / 12);
  const minV = Math.round(H / 10);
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
  const out = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) out[i] = bin[i] === 1 && erase[i] === 0 ? 0 : 255;
  const png = await sharp(out, { raw: { width: W, height: H, channels: 1 } }).png({ compressionLevel: 1 }).toBuffer();
  return { png, width: W, height: H };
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

  const words: OcrWord[] = [];
  let yOffset = 0;
  try {
    for (const f of files) {
      const img = await withTimeout(prepareBillImage(f.data), deadline - Date.now());
      if (!img) return { kind: "unclear", reason: "lowRes", partial: null };
      const worker = await withTimeout(getWorker(), deadline - Date.now());
      const { data } = await withTimeout(worker.recognize(img.png, {}, { blocks: true, text: false }), deadline - Date.now());
      for (const b of (data.blocks ?? []) as unknown as TessBlock[]) {
        for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
          if (!w.text.trim() || w.confidence < MIN_WORD_CONF) continue;
          words.push({ text: w.text, conf: w.confidence, x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0 + yOffset, y1: w.bbox.y1 + yOffset });
        }
      }
      yOffset += img.height + 200; // next page continues below, never on the same text line
    }
  } catch (e) {
    // The engine may be stuck mid-page after a timeout; a fresh one is cheaper than a hung instance.
    await resetWorker();
    return { kind: "unclear", reason: e instanceof Timeout ? "timeout" : "ocrError", partial: null };
  }
  return parseBillWords(words);
}
