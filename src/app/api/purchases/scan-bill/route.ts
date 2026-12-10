import { NextResponse } from "next/server";
import { generateText, Output } from "ai";
import { z } from "zod";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { requireInventoryEditor } from "@/lib/auth/get-profile";
import { extractedBillSchema, type ExtractedBill } from "@/lib/purchase-bill-scan";
import { readBillWithOcr } from "@/lib/bill-ocr/read";
import { mergeAiNames } from "@/lib/bill-ocr/parse";

/**
 * Supplier bill scan. Order (cheapest first, AI only as the last option):
 *  1. Free OCR on our own server (Tesseract, src/lib/bill-ocr). Used ONLY when the bill checks itself: every row's
 *     qty x rate = amount and the rows add up to the printed total. A clearly readable non-bill stops here.
 *  2. Gemini (then OpenRouter) when the free read is unsure: it also says whether this is a supplier bill and
 *     whether it is in English (other languages -> owner adds items by hand).
 *  3. No AI key and the free read is unsure -> ask for a clearer photo / manual entry. Never a guessed bill.
 */
export const maxDuration = 60;
const OCR_BUDGET_MS = 25_000; // leaves ~30 s for the AI fallback inside maxDuration

const MAX_FILES = 4;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024; // stay safely under Vercel's 4.5 MB request body cap
const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"]);

// Lightweight per-store sliding window to protect free-tier quota from accidental double-submits.
const storeHits = new Map<number, number[]>();
const WINDOW_MS = 5 * 60 * 1000;
const MAX_HITS_PER_WINDOW = 15;

function checkRateLimit(storeId: number): boolean {
  const now = Date.now();
  const recent = (storeHits.get(storeId) ?? []).filter((ts) => now - ts < WINDOW_MS);
  if (recent.length >= MAX_HITS_PER_WINDOW) return false;
  recent.push(now);
  storeHits.set(storeId, recent);
  return true;
}

const EXTRACTION_PROMPT = `You are an expert Indian pharmacy & FMCG distributor invoice reader.
Extract the supplier header, billed-to store, invoice totals, and every printed line item from the attached supplier bill (which may be rotated 90/180/270 degrees, multi-page, or have handwritten pen ticks/notes).

Strict rules:
1. If the image is rotated (90/180/270 degrees), mentally orient it upright FIRST so column headers are horizontal, then trace each row strictly along its horizontal baseline from Sr# to GST% — never shift a Batch, Exp, or GST% value onto an adjacent row.
2. Ignore handwritten pen checkmarks over product names and ignore handwritten notes (like "VAT ...", signatures, dates written by pen) — read only the printed invoice.
2. Supplier header: extract the distributor/agency's printed name, 15-character GSTIN (if present), phone/contact number, address, and drug license number.
3. Billed To: extract the customer/medical store name and GSTIN under "To:" / "Buyer" if printed.
4. Dates: normalize invoiceDate to YYYY-MM-DD (Indian bills use DD/MM/YYYY). For each item's expiryDate, if printed as MM/YY (e.g. 02/30), convert to the last day of that month (e.g. 2030-02-28). If Batch or Expiry is BLANK on the paper, return null — NEVER invent or copy from another row.
5a. packText: copy the Pack / Pkg / Packing column exactly as printed (e.g. "10S", "1X10", "15CAP", "60ML", "200M", "10PC", "3+1*"); null if that column is blank or absent. Never put a scheme there unless the bill printed it there.
5. Quantities: separate billed quantity and free/bonus/scheme quantity (e.g. "8" + "2" or "10+1" -> quantity=10, freeQuantity=1).
6. Rates & GST:
   - Extract the printed unit Rate, Discount %, GST % (0, 5, 12, 18), and printed line Amount.
   - Set isGstInclusive to false when item rates and line Amounts are GST-exclusive (taxable value) and CGST/SGST/IGST is added below Gross; set true when item rates already include GST.
   - Extract grossAmount (taxable/goods value before tax), taxAmount (sum of CGST + SGST or IGST if printed separately), and netAmount (final payable total).
7. Return all line items across all pages in order.
8. First decide two things:
   - isSupplierBill: true only for a supplier's purchase bill / tax invoice with item rows. A selfie, screenshot,
     prescription, receipt with no items, letter or any other picture -> false and bill = null.
   - isEnglish: true when the item rows are printed in English (Latin letters). If the item names are in Hindi,
     Marathi or any other script -> false and bill = null (the owner will type those items by hand).
   Only when both are true, fill bill.`;

const aiResultSchema = z.object({
  isSupplierBill: z.boolean(),
  isEnglish: z.boolean(),
  bill: extractedBillSchema.nullable(),
});

type AiOutcome = { ok: true; bill: ExtractedBill } | { ok: false; error: "notABill" | "notEnglish" };

async function extractWithModel(
  model: unknown,
  fileParts: { type: "file"; mediaType: string; data: Uint8Array }[],
): Promise<AiOutcome> {
  const { output } = await generateText({
    model: model as Parameters<typeof generateText>[0]["model"],
    output: Output.object({ schema: aiResultSchema }),
    messages: [
      {
        role: "user",
        content: [{ type: "text", text: EXTRACTION_PROMPT }, ...fileParts],
      },
    ],
  });
  if (!output.isSupplierBill) return { ok: false, error: "notABill" };
  if (!output.isEnglish) return { ok: false, error: "notEnglish" };
  if (!output.bill) throw new Error("AI returned no bill"); // -> next provider / extractionFailed
  return { ok: true, bill: output.bill };
}

function aiResponse(r: AiOutcome) {
  return r.ok
    ? NextResponse.json({ ok: true, bill: r.bill, source: "ai" })
    : NextResponse.json({ error: r.error }, { status: 422 });
}

export async function POST(req: Request) {
  const profile = await requireInventoryEditor();
  if (!profile?.store_id) {
    return NextResponse.json({ error: "notAuthorized" }, { status: 403 });
  }
  if (!checkRateLimit(profile.store_id)) {
    return NextResponse.json({ error: "rateLimited" }, { status: 429 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "invalidFile" }, { status: 400 });
  }

  const rawFiles = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (rawFiles.length === 0 || rawFiles.length > MAX_FILES) {
    return NextResponse.json({ error: "invalidFile" }, { status: 400 });
  }

  let totalBytes = 0;
  const fileParts: { type: "file"; mediaType: string; data: Uint8Array }[] = [];
  for (const file of rawFiles) {
    let mediaType = file.type === "image/jpg" ? "image/jpeg" : file.type;
    if (!mediaType && file.name.toLowerCase().endsWith(".pdf")) {
      mediaType = "application/pdf";
    }
    if (!ALLOWED_TYPES.has(mediaType)) {
      return NextResponse.json({ error: "invalidFile" }, { status: 400 });
    }
    totalBytes += file.size;
    if (totalBytes > MAX_TOTAL_BYTES) {
      return NextResponse.json({ error: "fileTooLarge" }, { status: 400 });
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    fileParts.push({ type: "file", mediaType, data: buf });
  }

  // 1. Free read first.
  const ocr = await readBillWithOcr(
    fileParts.map((f) => ({ mimeType: f.mediaType, data: Buffer.from(f.data) })),
    OCR_BUDGET_MS,
  );
  if (ocr.kind === "notABill") {
    return NextResponse.json({ error: "notABill" }, { status: 422 });
  }
  if (ocr.kind === "verified") {
    // Every number checked out. If a product name looks cut short / misread and an AI key exists, take ONLY the
    // names from the AI (when its rows line up with ours); the checked numbers always stay the free read's.
    if (ocr.namesDoubtful && hasAiKey()) {
      const ai = await readWithAi(fileParts);
      const merged = ai.outcome?.ok ? mergeAiNames(ocr.bill, ai.outcome.bill) : null;
      if (merged) return NextResponse.json({ ok: true, bill: merged, source: "ocr+ai" });
    }
    return NextResponse.json({ ok: true, bill: ocr.bill, source: "ocr" });
  }

  // 2. AI, only because the free read could not prove itself.
  if (!hasAiKey()) {
    // 3. Blurry, tilted, handwritten or not English -> the owner retakes the photo or types the items.
    return NextResponse.json({ error: "unclearPhoto" }, { status: 422 });
  }
  const ai = await readWithAi(fileParts);
  if (ai.outcome) return aiResponse(ai.outcome);
  const msg = ai.error instanceof Error ? ai.error.message : String(ai.error ?? "");
  const isRateLimit = /429|quota|rate limit|resource exhausted/i.test(msg);
  return NextResponse.json(
    { error: isRateLimit ? "rateLimited" : "extractionFailed" },
    { status: isRateLimit ? 429 : 502 },
  );
}

function hasAiKey() {
  return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || process.env.OPEN_ROUTER_API_KEY);
}

/** Gemini first, then OpenRouter. Never throws: { outcome } on an answer, { error } when both failed. */
async function readWithAi(
  fileParts: { type: "file"; mediaType: string; data: Uint8Array }[],
): Promise<{ outcome: AiOutcome; error?: undefined } | { outcome?: undefined; error: unknown }> {
  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  const openRouterKey = process.env.OPEN_ROUTER_API_KEY;
  let lastError: unknown = null;
  if (googleKey) {
    try {
      const google = createGoogleGenerativeAI({ apiKey: googleKey });
      const modelId = process.env.PURCHASE_SCAN_MODEL || "gemini-2.5-flash";
      return { outcome: await extractWithModel(google(modelId), fileParts) };
    } catch (err) {
      lastError = err;
      console.error("Purchase bill scan (Google) failed:", err);
    }
  }
  if (openRouterKey) {
    try {
      const openrouter = createOpenRouter({ apiKey: openRouterKey });
      const fallbackModel = process.env.OPEN_ROUTER_VISION_MODEL || "google/gemini-2.5-flash";
      return { outcome: await extractWithModel(openrouter(fallbackModel), fileParts) };
    } catch (err) {
      lastError = err;
      console.error("Purchase bill scan (OpenRouter) failed:", err);
    }
  }
  return { error: lastError };
}

