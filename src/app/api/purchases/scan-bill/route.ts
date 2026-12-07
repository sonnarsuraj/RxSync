import { NextResponse } from "next/server";
import { generateText, Output } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { requireInventoryEditor } from "@/lib/auth/get-profile";
import { extractedBillSchema, type ExtractedBill } from "@/lib/purchase-bill-scan";

export const maxDuration = 45;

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
5. Quantities: separate billed quantity and free/bonus/scheme quantity (e.g. "8" + "2" or "10+1" -> quantity=10, freeQuantity=1).
6. Rates & GST:
   - Extract the printed unit Rate, Discount %, GST % (0, 5, 12, 18), and printed line Amount.
   - Set isGstInclusive to false when item rates and line Amounts are GST-exclusive (taxable value) and CGST/SGST/IGST is added below Gross; set true when item rates already include GST.
   - Extract grossAmount (taxable/goods value before tax), taxAmount (sum of CGST + SGST or IGST if printed separately), and netAmount (final payable total).
7. Return all line items across all pages in order.`;

async function extractWithModel(
  model: unknown,
  fileParts: { type: "file"; mediaType: string; data: Uint8Array }[],
): Promise<ExtractedBill> {
  const { output } = await generateText({
    model: model as Parameters<typeof generateText>[0]["model"],
    output: Output.object({ schema: extractedBillSchema }),
    messages: [
      {
        role: "user",
        content: [{ type: "text", text: EXTRACTION_PROMPT }, ...fileParts],
      },
    ],
  });
  return output;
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

  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  const openRouterKey = process.env.OPEN_ROUTER_API_KEY;
  if (!googleKey && !openRouterKey) {
    return NextResponse.json({ error: "noApiKey" }, { status: 503 });
  }

  let lastError: unknown = null;

  if (googleKey) {
    try {
      const google = createGoogleGenerativeAI({ apiKey: googleKey });
      const modelId = process.env.PURCHASE_SCAN_MODEL || "gemini-2.5-flash";
      const bill = await extractWithModel(google(modelId), fileParts);
      return NextResponse.json({ ok: true, bill });
    } catch (err) {
      lastError = err;
      console.error("Purchase bill scan (Google) failed:", err);
    }
  }

  if (openRouterKey) {
    try {
      const openrouter = createOpenRouter({ apiKey: openRouterKey });
      const fallbackModel = process.env.OPEN_ROUTER_VISION_MODEL || "google/gemini-2.5-flash";
      const bill = await extractWithModel(openrouter(fallbackModel), fileParts);
      return NextResponse.json({ ok: true, bill });
    } catch (err) {
      lastError = err;
      console.error("Purchase bill scan (OpenRouter) failed:", err);
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError ?? "");
  const isRateLimit = /429|quota|rate limit|resource exhausted/i.test(msg);
  return NextResponse.json(
    { error: isRateLimit ? "rateLimited" : "extractionFailed" },
    { status: isRateLimit ? 429 : 502 },
  );
}
