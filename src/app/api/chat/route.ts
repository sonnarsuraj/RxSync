import {
  streamText,
  convertToModelMessages,
  createUIMessageStreamResponse,
  toUIMessageStream,
  tool,
  isStepCount,
  validateUIMessages,
  generateId,
  type InferUITools,
  type UIDataTypes,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { after } from "next/server";
import { cookies } from "next/headers";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { getStartOfTodayIST } from "@/lib/date-utils";
import { MAX_LOADED_MESSAGES, MAX_STORED_MESSAGES, saveChatMessages } from "@/lib/chat-history";
import { createFeedback, getMyStoreFeedback } from "@/lib/actions/feedback";
import { defaultLocale, isSupportedLocale, localeLabels } from "@/i18n/config";
import type { SupabaseClient } from "@supabase/supabase-js";
import { paymentModeLabel } from "@/lib/payment-split";

export const maxDuration = 30;

const openrouter = createOpenRouter({ apiKey: process.env.OPEN_ROUTER_API_KEY! });
const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
const google = googleKey ? createGoogleGenerativeAI({ apiKey: googleKey }) : null;

// Never fall back to "openrouter/free" — it's a real OpenRouter alias, but it randomly
// routes across every free model OpenRouter hosts, including non-chat ones (e.g. a content-
// moderation classifier), verified to return garbage like "User Safety: safe" to a normal
// question. DEFAULT_MODEL only matters if OPEN_ROUTER_MODEL is unset (e.g. a misconfigured
// preview/staging env) — it must stay a real pinned chat model, not that alias.
const DEFAULT_MODEL = "google/gemma-4-31b-it:free";

// OpenRouter's free-tier models share a small upstream quota per provider and do get
// rate-limited under real traffic (verified directly: google/gemma-4-31b-it:free 429'd
// after only a few requests in testing here). These fallbacks are OpenRouter's `models`
// request field — if the primary model 429s/is unavailable, OpenRouter itself retries the
// request against the next model in the list before giving up.
const FALLBACK_MODELS = ["minimax/minimax-m3:free", "nvidia/nemotron-3-super-120b-a12b:free"];

function getPageContextDescription(path?: string): string {
  if (!path) return "General Dashboard";
  if (path === "/dashboard") return "Store Overview Dashboard (showing KPI metrics, low stock warnings, recent sales)";
  if (path.startsWith("/dashboard/billing")) return "Billing / POS Counter (creating sales invoices, scanning barcodes)";
  if (path.startsWith("/dashboard/inventory")) return "Inventory Catalog (viewing medicine stock, batches, expiry dates, adjusting stock)";
  if (path.startsWith("/dashboard/purchases/new")) return "New Purchase Bill Entry (receiving stock from suppliers)";
  if (path.startsWith("/dashboard/purchases")) return "Purchases History (supplier invoices and stock entries)";
  const invoiceMatch = path.match(/\/dashboard\/sales\/(\d+)\/invoice/);
  if (invoiceMatch) {
    return `Sale Invoice View (Viewing Tax Invoice for Sale ID #${invoiceMatch[1]}, printable invoice sheet, items, and payments)`;
  }
  if (path.startsWith("/dashboard/sales")) return "Sales History & Bills Directory";
  if (path.match(/\/dashboard\/customers\/\d+/)) {
    const id = path.split("/").pop();
    return `Customer Detail Page (Customer ID #${id}, showing their merged billing ledger, advance or Udhaar debt)`;
  }
  if (path.startsWith("/dashboard/customers")) return "Customers Directory (customer list and Udhaar receivables)";
  if (path.startsWith("/dashboard/suppliers")) return "Suppliers Network (vendor list and payables)";
  if (path.startsWith("/dashboard/reports")) return "Reports & GST Analytics (sales trends, gross profit, expiry)";
  if (path.startsWith("/dashboard/settings")) return "Store Settings & Preferences (GSTIN, store details, profile)";
  return `Path: ${path}`;
}

// Tools are built per-request (they close over the request's own RLS-scoped Supabase
// client and store_id) but declared at module scope so their concrete input/output types
// can be inferred once via InferUITools below, instead of losing that inference by boxing
// them into the generic ToolSet type inline inside the request handler.
function buildTools(supabase: SupabaseClient, storeId: number | null) {
  // Every query below goes through the regular (RLS-respecting) client, the same one
  // every server action in this app uses — store isolation is enforced by Postgres RLS
  // (store_id = private.current_store_id()), not by anything these tools do themselves.
  // The explicit .eq("store_id", storeId) on top mirrors this app's existing convention
  // (see dashboard/page.tsx) rather than relying on RLS alone.
  return {
    getLowStockItems: tool({
      description:
        "List medicines currently at or below their reorder level for this store " +
        "(running low on stock, may need reordering soon).",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(20).optional().describe("Max items to return, default 10"),
      }),
      execute: async ({ limit }) => {
        let query = supabase
          .from("v_low_stock")
          .select("medicine_id, name, unit_label, total_quantity_on_hand, reorder_level")
          .order("total_quantity_on_hand")
          .limit(limit ?? 10);
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not fetch low-stock items." };
        if (!data?.length) return { items: [], note: "Nothing is currently low on stock." };
        return {
          items: data.map((row) => ({
            medicineId: row.medicine_id,
            name: row.name,
            quantityOnHand: `${row.total_quantity_on_hand} ${row.unit_label}`,
            reorderLevel: row.reorder_level,
          })),
        };
      },
    }),

    getExpiringBatches: tool({
      description: "List medicine batches expiring soon for this store (FEFO expiry watch).",
      inputSchema: z.object({
        withinDays: z
          .number()
          .int()
          .min(1)
          .max(180)
          .optional()
          .describe("Look-ahead window in days, default 30"),
      }),
      execute: async ({ withinDays }) => {
        let query = supabase
          .from("v_expiring_batches")
          .select("medicine_name, days_to_expiry")
          .lte("days_to_expiry", withinDays ?? 30)
          .order("days_to_expiry")
          .limit(15);
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not fetch expiring batches." };
        if (!data?.length) return { batches: [], note: "Nothing is expiring in that window." };
        return {
          batches: data.map((row) => ({
            medicineName: row.medicine_name,
            daysToExpiry: row.days_to_expiry,
          })),
        };
      },
    }),

    getTodaySalesSummary: tool({
      description: "Get a summary of today's completed sales for this store (total revenue and count).",
      inputSchema: z.object({}),
      execute: async () => {
        const startOfToday = getStartOfTodayIST();
        let query = supabase
          .from("sales")
          .select("total")
          .eq("status", "completed")
          .gte("sale_date", startOfToday.toISOString());
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not fetch today's sales." };
        const total = (data ?? []).reduce((sum, row) => sum + Number(row.total), 0);
        return { salesCount: data?.length ?? 0, totalRevenue: formatCurrency(total) };
      },
    }),

    searchCustomerBalance: tool({
      description: "Look up a customer's outstanding udhaar (credit) balance by name or phone number.",
      inputSchema: z.object({
        query: z.string().min(2).max(60).describe("Customer name or phone number to search for"),
      }),
      execute: async ({ query: rawQuery }) => {
        // Strip characters meaningful to PostgREST's filter syntax before interpolating
        // into .or() — defense-in-depth, not a security boundary (RLS already scopes the
        // result set to this store regardless of what the search string does). `_` is
        // included because ILIKE treats it as a single-char wildcard, same as `%`.
        const q = rawQuery.replace(/[,()%_]/g, "").trim();
        if (!q) return { customers: [], note: "No usable search text." };
        let query = supabase
          .from("customers")
          .select("id, name, phone, credit_balance")
          .or(`name.ilike.%${q}%,phone.ilike.%${q}%`)
          .limit(5);
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not search customers." };
        if (!data?.length) return { customers: [], note: "No matching customer found." };
        return {
          customers: data.map((row) => ({
            id: row.id,
            name: row.name,
            phone: row.phone,
            outstandingBalance: formatCurrency(row.credit_balance),
          })),
        };
      },
    }),

    // The one write-capable tool here — every other tool above is read-only.
    // Reuses createFeedback() (the same action the manual "Send feedback"
    // form calls) rather than inserting directly, so this path can never
    // drift from that one's validation/scoping — both write through the
    // exact same store_id/created_by logic and the same table everyone else
    // (including the admin's own reply flow) already reads from.
    fileFeedbackTicket: tool({
      description:
        "File a support ticket for the RxSync team once you and the user have agreed this is " +
        "a real bug, a missing/not-yet-possible feature, or a question you genuinely can't " +
        "answer from what you know about RxSync. Do NOT call this for anything you can just " +
        "explain — only after telling the user you're logging it, so they're never surprised " +
        "a ticket appeared.",
      inputSchema: z.object({
        type: z.enum(["bug", "suggestion", "question", "other"]).describe(
          "bug = something in the app is broken/wrong. suggestion = a feature that doesn't " +
          "exist yet. question = something you couldn't answer yourself. other = anything else.",
        ),
        title: z.string().min(4).max(120).describe("A short, specific summary — e.g. 'GST total wrong on split-batch sale', not 'issue'."),
        description: z.string().min(10).max(2000).describe(
          "The actual problem in the user's own words, plus whatever you clarified with them: " +
          "what they expected, what happened instead, and which screen/action it involves. " +
          "Write it the way the user would want the RxSync team to read it, not a transcript.",
        ),
      }),
      execute: async ({ type, title, description }) => {
        try {
          await createFeedback({ type, title, description });
          return {
            filed: true,
            note: "Logged. It'll show up under the profile menu → My Feedback, and the RxSync team will reply there.",
          };
        } catch (e) {
          return { filed: false, error: e instanceof Error ? e.message : "Could not file the ticket." };
        }
      },
    }),

    // Reuses getMyStoreFeedback() (the same query the "My Feedback" page runs) rather than
    // a fresh select, so "any update on my ticket" always reflects exactly what that page
    // would show — including store_message, which is the only signal a reply exists.
    checkTicketStatus: tool({
      description:
        "Look up the status of this store's previously filed feedback tickets (bugs, " +
        "suggestions, questions), most recent first — use this when asked something like " +
        "'any update on my ticket' or 'what happened to the bug I reported'.",
      inputSchema: z.object({}),
      execute: async () => {
        const rows = await getMyStoreFeedback();
        if (!rows.length) return { tickets: [], note: "No tickets have been filed yet." };
        return {
          tickets: rows.slice(0, 5).map((row) => ({
            id: row.id,
            title: row.title,
            status: row.status,
          })),
        };
      },
    }),

    searchMedicineStock: tool({
      description: "Look up how much stock a specific medicine has right now, by name.",
      inputSchema: z.object({
        query: z.string().min(2).max(80).describe("Medicine name or partial name to search for"),
      }),
      execute: async ({ query: rawQuery }) => {
        // `_` stripped alongside `,()%` — ILIKE treats it as a single-char wildcard too.
        const q = rawQuery.replace(/[,()%_]/g, "").trim();
        if (!q) return { medicines: [], note: "No usable search text." };
        let medicineQuery = supabase
          .from("medicines")
          .select("id, name, unit_label")
          .eq("is_active", true)
          .ilike("name", `%${q}%`)
          .limit(5);
        if (storeId) medicineQuery = medicineQuery.eq("store_id", storeId);
        const { data: medicines, error: medicineError } = await medicineQuery;
        if (medicineError) return { error: "Could not search medicines." };
        if (!medicines?.length) return { medicines: [], note: "No matching medicine found." };

        let batchQuery = supabase
          .from("medicine_batches")
          .select("medicine_id, quantity_on_hand")
          .in(
            "medicine_id",
            medicines.map((m) => m.id),
          );
        if (storeId) batchQuery = batchQuery.eq("store_id", storeId);
        const { data: batches, error: batchError } = await batchQuery;
        if (batchError) return { error: "Could not fetch stock levels." };

        const stockByMedicineId = new Map<number, number>();
        for (const batch of batches ?? []) {
          stockByMedicineId.set(
            batch.medicine_id,
            (stockByMedicineId.get(batch.medicine_id) ?? 0) + Number(batch.quantity_on_hand),
          );
        }

        return {
          medicines: medicines.map((m) => ({
            id: m.id,
            name: m.name,
            quantityOnHand: `${stockByMedicineId.get(m.id) ?? 0} ${m.unit_label}`,
          })),
        };
      },
    }),

    // Deliberately checks one fact only (is the GSTIN field set) and never claims anything
    // about GSTR-1/GSTR-3B filing correctness — that needs an accountant, and this tool has
    // no way to actually verify it. The system prompt reinforces the same boundary so the
    // model doesn't overstate what a "yes" here means.
    checkStoreGstSetup: tool({
      description:
        "Check whether this store's GSTIN (GST registration number) is set in Settings. This " +
        "is a basic setup check only — it does NOT verify GSTR-1/GSTR-3B filing correctness. " +
        "Use for questions like 'is my GST set up' or 'why is my GSTIN missing from invoices'.",
      inputSchema: z.object({}),
      execute: async () => {
        let query = supabase.from("stores").select("gstin").limit(1);
        if (storeId) query = query.eq("id", storeId);
        const { data, error } = await query.maybeSingle();
        if (error) return { error: "Could not check GST setup." };
        return { gstinSet: !!data?.gstin, gstin: data?.gstin ?? null };
      },
    }),

    getInvoiceDetails: tool({
      description:
        "Look up full details of a specific sales invoice / bill (by ID or invoice number, or for the current invoice on screen). " +
        "Returns invoice number, date, customer details, payment method, totals, and line items (medicine, quantity, batch, expiry, price).",
      inputSchema: z.object({
        saleId: z.number().int().optional().describe("Sale ID (e.g. 915)"),
        invoiceNo: z.string().optional().describe("Invoice number (e.g. INV-20261009-0001)"),
      }),
      execute: async ({ saleId, invoiceNo }) => {
        let query = supabase
          .from("sales")
          .select(`
            id,
            sale_number,
            sale_date,
            status,
            payment_mode,
            cash_portion,
            round_off,
            total,
            discount_amount,
            amount_paid,
            customers (id, name, phone, credit_balance),
            sale_items (
              id,
              quantity,
              free_quantity,
              mrp,
              unit_price,
              line_total,
              medicines (name, unit_label),
              medicine_batches (batch_no, expiry_date)
            )
          `);
        if (storeId) query = query.eq("store_id", storeId);
        if (saleId) {
          query = query.eq("id", saleId);
        } else if (invoiceNo) {
          query = query.ilike("sale_number", `%${invoiceNo.trim()}%`);
        } else {
          query = query.order("sale_date", { ascending: false }).limit(1);
        }
        const { data, error } = await query.maybeSingle();
        if (error || !data) return { error: "Could not find invoice." };

        const cust = (data.customers as unknown) as { id: number; name: string; phone: string | null; credit_balance: number | null } | null;
        const items = ((data.sale_items as unknown) as Array<{
          id: number;
          quantity: number;
          free_quantity: number;
          mrp: number;
          unit_price: number;
          line_total: number;
          medicines: { name: string; unit_label: string } | null;
          medicine_batches: { batch_no: string; expiry_date: string } | null;
        }> | null) ?? [];

        return {
          sale: {
            id: data.id,
            invoiceNo: data.sale_number,
            saleDate: data.sale_date,
            status: data.status,
            paymentMethod: paymentModeLabel(data),
            roundOff: Number(data.round_off) !== 0 ? formatCurrency(Number(data.round_off)) : null,
            total: formatCurrency(Number(data.total)),
            rawTotal: Number(data.total),
            amountPaid: formatCurrency(Number(data.amount_paid)),
            discountAmount: Number(data.discount_amount) > 0 ? formatCurrency(Number(data.discount_amount)) : null,
            customerName: cust?.name ?? "Cash Customer",
            customerPhone: cust?.phone ?? null,
            customerCreditBalance: cust?.credit_balance ? formatCurrency(Number(cust.credit_balance)) : null,
            items: items.map((it) => ({
              name: it.medicines?.name ?? "Medicine",
              quantity: `${it.quantity}${it.free_quantity > 0 ? ` + ${it.free_quantity} free` : ""} ${it.medicines?.unit_label ?? ""}`.trim(),
              batchNo: it.medicine_batches?.batch_no ?? "-",
              expiryDate: it.medicine_batches?.expiry_date ? it.medicine_batches.expiry_date.slice(0, 7) : "-",
              unitPrice: formatCurrency(Number(it.unit_price)),
              lineTotal: formatCurrency(Number(it.line_total)),
            })),
          },
        };
      },
    }),

    getSupplierPayables: tool({
      description: "Look up supplier payables (amounts owed to suppliers/distributors) for this store.",
      inputSchema: z.object({
        query: z.string().optional().describe("Optional supplier name to search for"),
      }),
      execute: async ({ query: rawQuery }) => {
        let q = supabase
          .from("suppliers")
          .select("id, name, phone, payable_balance")
          .order("payable_balance", { ascending: false });
        if (storeId) q = q.eq("store_id", storeId);
        if (rawQuery?.trim()) {
          const sanitized = rawQuery.replace(/[,()%_]/g, "").trim();
          q = q.ilike("name", `%${sanitized}%`);
        } else {
          q = q.gt("payable_balance", 0).limit(8);
        }
        const { data, error } = await q;
        if (error) return { error: "Could not fetch supplier payables." };
        if (!data?.length) return { suppliers: [], note: "No supplier payables found." };
        return {
          suppliers: data.map((s) => ({
            id: s.id,
            name: s.name,
            phone: s.phone,
            payableBalance: formatCurrency(Number(s.payable_balance)),
          })),
        };
      },
    }),

    getTopSellingMedicines: tool({
      description: "Get the top selling medicines by quantity sold in the last 30 days.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(10).optional().describe("Number of items to return (default 5)"),
      }),
      execute: async ({ limit = 5 }) => {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        let query = supabase
          .from("sale_items")
          .select("quantity, line_total, medicines!inner(id, name, unit_label), sales!inner(sale_date, status, store_id)")
          .eq("sales.status", "completed")
          .gte("sales.sale_date", thirtyDaysAgo);
        if (storeId) query = query.eq("sales.store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not fetch top selling medicines." };
        if (!data?.length) return { medicines: [], note: "No completed sales recorded in the last 30 days." };

        const map = new Map<number, { id: number; name: string; unit_label: string; quantity: number; revenue: number }>();
        for (const row of data) {
          const med = row.medicines as unknown as { id: number; name: string; unit_label: string } | null;
          if (!med) continue;
          const prev = map.get(med.id) ?? { id: med.id, name: med.name, unit_label: med.unit_label, quantity: 0, revenue: 0 };
          prev.quantity += Number(row.quantity || 0);
          prev.revenue += Number(row.line_total || 0);
          map.set(med.id, prev);
        }

        const sorted = Array.from(map.values())
          .sort((a, b) => b.quantity - a.quantity)
          .slice(0, limit);

        return {
          medicines: sorted.map((m, idx) => ({
            rank: idx + 1,
            medicineId: m.id,
            name: m.name,
            quantitySold: `${m.quantity} ${m.unit_label}`,
            revenue: formatCurrency(m.revenue),
          })),
        };
      },
    }),
  };
}

// Request guards. The widget sends at most MAX_STORED_MESSAGES messages; 1.5 MB of JSON is far above a real
// conversation and far below anything that would hurt. One typed/spoken question never needs more than ~8k chars.
const MAX_CHAT_BODY_CHARS = 1_500_000;
const MAX_CHAT_MESSAGE_CHARS = 8_000;

/** The recent part of the conversation the model gets: the last MAX_LOADED_MESSAGES, starting on a user turn (a
 *  window that opens on an assistant reply would hand the model an answer with its question cut off). Each UI
 *  message carries its own tool calls and results, so cutting between messages never splits a tool exchange. */
function modelWindow<T extends { role: string }>(messages: T[]): T[] {
  const recent = messages.slice(-MAX_LOADED_MESSAGES);
  const firstUser = recent.findIndex((m) => m.role === "user");
  return firstUser > 0 ? recent.slice(firstUser) : recent;
}

type ChatTools = ReturnType<typeof buildTools>;
export type ChatUIMessage = UIMessage<never, UIDataTypes, InferUITools<ChatTools>>;

export async function POST(req: Request) {
  const profile = await getCurrentProfile();
  if (!profile) {
    return new Response("Unauthorized", { status: 401 });
  }
  // A platform_admin who isn't currently impersonating a store has
  // profile.store_id === null — every tool below does `if (storeId) ...eq(...)`,
  // silently skipping the store filter and falling through to the
  // platform_admin_all RLS policies, which have no per-tenant restriction at
  // all. Every tool's description promises "for this store"; with no store
  // in context there is no safe query to run, so refuse instead of
  // aggregating every tenant's data into one answer.
  if (!profile.store_id) {
    return new Response("No store selected — impersonate a store first.", { status: 403 });
  }

  // The client sends the whole conversation every turn. A normal one (≤60 stored messages with tool results) is far
  // below this; anything bigger is not from the widget and would only cost tokens.
  const rawBody = await req.text();
  if (rawBody.length > MAX_CHAT_BODY_CHARS) {
    return new Response("Conversation too long. Start a new chat.", { status: 413 });
  }
  let body: { messages?: unknown; currentPath?: unknown };
  try {
    body = JSON.parse(rawBody);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return new Response("Bad request", { status: 400 });
  }
  const messages = (body.messages as ChatUIMessage[]).slice(-MAX_STORED_MESSAGES);
  const currentPath = typeof body.currentPath === "string" ? body.currentPath : undefined;
  // The newest user turn's own text (earlier turns and tool results are bounded by the body cap above).
  const last = messages[messages.length - 1] as { role?: unknown; parts?: unknown } | undefined;
  const lastText =
    last?.role === "user" && Array.isArray(last.parts)
      ? last.parts.reduce((n: number, p: { type?: unknown; text?: unknown }) => n + (p?.type === "text" && typeof p.text === "string" ? p.text.length : 0), 0)
      : 0;
  if (lastText > MAX_CHAT_MESSAGE_CHARS) {
    return new Response("Message too long. Please shorten it.", { status: 413 });
  }

  const supabase = await createClient();

  // Per-user allowance, counted in the database (Vercel instances share no memory). Without it one user could use
  // up the shared provider quota for every store. The body is the same JSON the provider's daily-cap error sends,
  // so the widget shows its calm "back at <time>" state instead of a retry loop.
  const { data: quota, error: quotaError } = await supabase.rpc("consume_chat_request");
  const usage = (quota as { allowed: boolean; retry_at: string | null }[] | null)?.[0];
  if (quotaError) {
    // Fail open: a counting hiccup must not take the assistant down (the watched fetch logs the failure).
    console.error("consume_chat_request failed", quotaError.message);
  } else if (usage && !usage.allowed) {
    return new Response(
      JSON.stringify({ kind: "quota_exhausted", resetAt: usage.retry_at ?? new Date(Date.now() + 3_600_000).toISOString() }),
      { status: 429, headers: { "Content-Type": "application/json" } },
    );
  }
  const storeId = profile.store_id;
  const tools = buildTools(supabase, storeId);

  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get("locale")?.value;
  const locale = isSupportedLocale(cookieLocale) ? cookieLocale : defaultLocale;
  // Same load pattern as src/i18n/request.ts — a Route Handler has no next-intl request
  // context of its own, so this reads the same JSON file directly rather than pulling in
  // next-intl/server for two strings.
  const chatMessages = (await import(`../../../../messages/${locale}.json`)).default.Chat as Record<
    string,
    string
  >;

  // Stored history can predate a change to a tool's name/schema, so validate before
  // handing it to the model rather than assuming persisted tool-call shapes still match.
  // A future tool rename/schema change would otherwise make this throw for every
  // subsequent request from anyone whose persisted history references the old shape —
  // a silent, permanent per-user 500 with no self-healing path, since the client just
  // resends the same now-invalid history on retry. Falls back to re-validating only the
  // newest message (a fresh user turn, never itself stale) so the conversation can
  // continue; the resulting save overwrites the poisoned stored row going forward.
  let validatedMessages: ChatUIMessage[];
  try {
    validatedMessages = await validateUIMessages<ChatUIMessage>({ messages, tools });
  } catch (err) {
    console.error("Chat history failed validation, discarding older messages:", err);
    const lastMessage = messages[messages.length - 1];
    validatedMessages = lastMessage
      ? await validateUIMessages<ChatUIMessage>({ messages: [lastMessage], tools })
      : [];
  }

  const useGoogleDirect = !!google && !process.env.OPEN_ROUTER_MODEL;
  const activeModel = useGoogleDirect
    ? google("gemini-2.0-flash")
    : openrouter(process.env.OPEN_ROUTER_MODEL || DEFAULT_MODEL);

  const pageContext = getPageContextDescription(currentPath);

  const result = streamText({
    model: activeModel as unknown as Parameters<typeof streamText>[0]["model"],
    // Default is 2 — live-observed (2026-09-30) that combined with 3 models in the
    // OpenRouter fallback list below, a single account-wide daily-quota exhaustion (see
    // the onError handling further down) meant up to 9 total attempts with growing
    // backoff delays, all guaranteed to fail the same way: unlike a model being
    // individually overloaded, an account-level daily cap isn't something another retry
    // or another model in the list can route around. The user sat on "Thinking..." for
    // well over a minute before ever seeing the graceful "back at X" message this was
    // built for. 1 retry still gives real transient blips (a dropped connection, a
    // genuinely momentary overload) one more chance without that worst case.
    maxRetries: 1,
    instructions:
      "You are the in-app assistant for RxSync, a pharmacy management ERP built for Indian " +
      "medical store owners and staff. The app covers: inventory with FEFO (First-Expiry-" +
      "First-Out) batch tracking, low-stock and expiry alerts, purchases and supplier " +
      "payables, counter billing/POS with barcode scanning, customer udhaar (credit) " +
      "tracking, GST-compliant invoicing and GSTR-1/GSTR-3B exports, the Schedule H/H1 " +
      "regulatory register, WhatsApp invoice and payment-receipt sharing, and reports " +
      "(daily sales, gross profit, outstanding, ledger). Staff roles are Owner, " +
      "Pharmacist, Accountant, and Staff, each with different access. Use this to answer " +
      "'how do I do X in RxSync' questions concretely, pointing to the relevant section " +
      "(e.g. Inventory, Billing, Reports, Settings) by name. You also have tools to look up " +
      "this store's live data (low stock, expiring batches, today's sales, customer balance, " +
      "medicine stock, invoice details, supplier payables, top sellers, GSTIN setup, " +
      "or ticket status) — use them whenever the question calls for verified data or invoices. " +
      "Be concise and practical.\n\n" +
      `User role: "${profile.role}". ` +
      `Current active screen: "${pageContext}" (URL: ${currentPath || "/dashboard"}). ` +
      "If the user asks context-dependent questions about what is on their screen (e.g. 'what is their balance', " +
      "'how do I use this screen', 'where is the restock button'), ground your reply in this current page context.\n\n" +
      "Some questions need more than one tool — e.g. cross-referencing low stock against " +
      "recent sales, or a customer's balance alongside their contact details. Call as many " +
      "tools as the question actually needs in the same turn rather than treating each one in " +
      "isolation. If a medicine or customer search comes back with more than one match, don't " +
      "guess which one they meant or dump every result as if it answers the question — ask " +
      "which one, using a distinguishing detail (e.g. phone number, or which batch). The GST " +
      "setup check only confirms whether a GSTIN is on file — never present that as confirming " +
      "GSTR-1/GSTR-3B filing is correct or ready; that needs their accountant. When you " +
      "describe what a tool found, put it in plain words for a pharmacy owner — never echo a " +
      "tool's internal field name or result format (e.g. don't write something like " +
      "\"gstinSet = false\"), just say what it means.\n\n" +
      "When someone describes a problem, work out which of these it is before responding:\n" +
      "1. Something they can already do, they just don't know how — explain the exact steps " +
      "(which page, which button) using what you know about RxSync above. Don't file a ticket " +
      "for this, even if they call it a 'bug' or 'issue' themselves — most support requests " +
      "turn out to be this.\n" +
      "2. A genuine bug — something in the app is behaving wrong (an error, a wrong number, " +
      "a broken screen). Ask whatever's needed to pin it down (which page, what they did, " +
      "what they expected vs. what happened) if they haven't already said. Before filing, if " +
      "you haven't already checked this conversation, call checkTicketStatus — if an existing " +
      "open ticket sounds like the same issue, ask whether this is a new problem or the same " +
      "one instead of filing a near-duplicate. Otherwise tell them you're logging it and call " +
      "fileFeedbackTicket with type 'bug'.\n" +
      "3. Something RxSync genuinely can't do yet — say so plainly, don't imply it's coming. " +
      "Then offer to log it as a suggestion; only file it (type 'suggestion') if they want " +
      "that, not automatically.\n" +
      "4. A real question outside what you can answer — tell them you don't know, offer to " +
      "log it (type 'question') so the team can get back to them, and only file it if they " +
      "agree.\n" +
      "Always say in plain words that you're filing a ticket before you call the tool — never " +
      "file one silently. After filing, tell them it'll show up under their profile menu → My " +
      "Feedback, where the team's reply will also appear. Never fabricate a title or " +
      "description from a guess; if you don't have enough to file a clear, specific ticket, " +
      "ask one more question first.\n\n" +
      "If asked something outside your knowledge or outside the scope of running a pharmacy " +
      "business, say so plainly instead of guessing. The chat UI renders a small subset of " +
      "markdown: **bold**, code badges (`badge`), bullet/numbered lists, mini tables, and in-app links. " +
      "When guiding users to pages, you can provide helpful in-app markdown links like [Billing](/dashboard/billing), " +
      "[Inventory](/dashboard/inventory), [Purchases](/dashboard/purchases), or [Reports](/dashboard/reports).\n\n" +
      `Respond in ${localeLabels[locale]} — this is the language the user has the app set to ` +
      "right now — regardless of what language they type their question in, unless they " +
      "explicitly ask you to switch languages.",
    // The whole conversation is still saved (originalMessages below); the model only needs the recent part.
    messages: await convertToModelMessages(modelWindow(validatedMessages)),
    tools,
    stopWhen: isStepCount(5),
    providerOptions: useGoogleDirect
      ? undefined
      : {
          openrouter: {
            models: FALLBACK_MODELS,
          },
        },
  });

  // Consume the stream server-side so a client disconnect (tab closed, network drop)
  // doesn't cut generation short before onEnd gets to persist it.
  result.consumeStream();

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: validatedMessages,
      // Without this, an assistant message gets id "" whenever neither the
      // model's own stream nor the previous message supplies one (true for
      // every OpenRouter response here) — every reply after the first in a
      // conversation collides on that same empty-string id once persisted
      // and reloaded, which is what produced React's duplicate-key warning
      // in ChatWidget (keyed on message.id).
      generateMessageId: generateId,
      // Default onError only returns a generic client message with no logging
      // at all — a mid-stream upstream failure (OpenRouter 429 despite the
      // fallback list, a network drop) would otherwise vanish with zero
      // server-side trace of what happened or to whom. Distinguishing a
      // retryable provider failure (rate-limited/overloaded — live-observed
      // as both a mid-stream StreamProviderError, e.g. "Nvidia: Service
      // temporarily overloaded", AND a pre-stream 429 rejection that ISN'T a
      // StreamProviderError instance at all) from anything else (a real bug
      // on our side) matters to the user: one says "try again shortly, this
      // isn't you", the other shouldn't pretend to know the cause. Checking
      // the `isRetryable` field structurally rather than via `instanceof
      // StreamProviderError` is deliberate — that one class doesn't cover
      // every retryable shape the AI SDK/provider actually throws.
      onError: (error) => {
        console.error("Chat stream error:", error);

        // Once maxRetries is exhausted, the AI SDK wraps the real failure in a
        // RetryError — the fields below live on ITS `lastError`, not on the RetryError
        // itself (live-observed, 2026-09-30: the daily-quota case below stopped being
        // detected the moment maxRetries dropped from the default 2 to 1, because that
        // changed which shape actually reaches onError). Unwrap one level when present;
        // fall back to the error as-is for anything that wasn't retried at all.
        const outer = typeof error === "object" && error !== null ? (error as Record<string, unknown>) : null;
        const inner = outer && "lastError" in outer ? outer.lastError : error;
        const errObj = typeof inner === "object" && inner !== null ? (inner as Record<string, unknown>) : null;

        // OpenRouter's free tier has a hard *daily* cap on top of the per-minute one
        // (live-observed, 2026-09-30: 50 requests/day) — once hit, every request 429s
        // with X-RateLimit-Remaining: 0 until X-RateLimit-Reset, no matter how many times
        // the user hits Retry. That's a fundamentally different situation from "busy right
        // now, try again in a bit": retrying is actively pointless here, so this is
        // signaled distinctly (a small JSON payload instead of a plain string) so the
        // client can show a calm "back at X" state and hold the user off instead of
        // looping them through dead-end retries. `onError` can only return a string —
        // there's no structured-payload option — so this is deliberately parsed as JSON
        // on the client, falling back to plain display text for every other error shape.
        const headers =
          errObj && "responseHeaders" in errObj ? (errObj.responseHeaders as Record<string, string> | undefined) : undefined;
        const remaining = headers?.["x-ratelimit-remaining"];
        const resetAt = headers?.["x-ratelimit-reset"];
        if (remaining === "0" && resetAt && !Number.isNaN(Number(resetAt))) {
          return JSON.stringify({ kind: "quota_exhausted", resetAt: new Date(Number(resetAt)).toISOString() });
        }

        const isRetryable = !!errObj && "isRetryable" in errObj && errObj.isRetryable === true;
        return isRetryable ? chatMessages.errorProviderBusy : chatMessages.errorMessage;
      },
      onEnd: ({ messages: finalMessages }) => {
        // Persisting after the response has been sent — after() keeps this work alive
        // on Vercel even once the stream itself has finished/the client disconnected.
        after(() => saveChatMessages(profile.id, storeId, finalMessages));
      },
    }),
  });
}
