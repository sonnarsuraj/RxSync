import {
  streamText,
  convertToModelMessages,
  createUIMessageStreamResponse,
  toUIMessageStream,
  tool,
  isStepCount,
  validateUIMessages,
  type InferUITools,
  type UIDataTypes,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { after } from "next/server";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { createClient } from "@/lib/supabase/server";
import { formatCurrency } from "@/lib/utils";
import { saveChatMessages } from "@/lib/chat-history";
import type { SupabaseClient } from "@supabase/supabase-js";

export const maxDuration = 30;

const openrouter = createOpenRouter({ apiKey: process.env.OPEN_ROUTER_API_KEY! });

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
          .select("name, unit_label, total_quantity_on_hand, reorder_level")
          .order("total_quantity_on_hand")
          .limit(limit ?? 10);
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not fetch low-stock items." };
        if (!data?.length) return { items: [], note: "Nothing is currently low on stock." };
        return {
          items: data.map((row) => ({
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
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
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
        // result set to this store regardless of what the search string does).
        const q = rawQuery.replace(/[,()%]/g, "").trim();
        if (!q) return { customers: [], note: "No usable search text." };
        let query = supabase
          .from("customers")
          .select("name, phone, credit_balance")
          .or(`name.ilike.%${q}%,phone.ilike.%${q}%`)
          .limit(5);
        if (storeId) query = query.eq("store_id", storeId);
        const { data, error } = await query;
        if (error) return { error: "Could not search customers." };
        if (!data?.length) return { customers: [], note: "No matching customer found." };
        return {
          customers: data.map((row) => ({
            name: row.name,
            phone: row.phone,
            outstandingBalance: formatCurrency(row.credit_balance),
          })),
        };
      },
    }),
  };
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

  const { messages }: { messages: ChatUIMessage[] } = await req.json();
  const supabase = await createClient();
  const storeId = profile.store_id;
  const tools = buildTools(supabase, storeId);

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

  const result = streamText({
    model: openrouter(process.env.OPEN_ROUTER_MODEL || DEFAULT_MODEL),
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
      "this store's live data (low stock, expiring batches, today's sales, a customer's " +
      "credit balance) — use them whenever the question calls for current numbers instead " +
      "of guessing. Be concise and practical. If asked something outside your knowledge or " +
      "outside the scope of running a pharmacy business, say so plainly instead of " +
      "guessing. Respond in plain prose only — the chat UI renders text as-is with no " +
      "markdown support, so never use asterisks, headers, numbered/bulleted markdown " +
      "lists, or code fences; use short sentences or plain dashes for a list instead.",
    messages: await convertToModelMessages(validatedMessages),
    tools,
    stopWhen: isStepCount(5),
    providerOptions: {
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
      // Default onError only returns a generic client message with no logging
      // at all — a mid-stream upstream failure (OpenRouter 429 despite the
      // fallback list, a network drop) would otherwise vanish with zero
      // server-side trace of what happened or to whom.
      onError: (error) => {
        console.error("Chat stream error:", error);
        return "Something went wrong. Please try again.";
      },
      onEnd: ({ messages: finalMessages }) => {
        // Persisting after the response has been sent — after() keeps this work alive
        // on Vercel even once the stream itself has finished/the client disconnected.
        after(() => saveChatMessages(profile.id, storeId, finalMessages));
      },
    }),
  });
}
