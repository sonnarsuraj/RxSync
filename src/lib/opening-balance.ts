import type { SupabaseClient } from "@supabase/supabase-js";

// Shared by the single-customer form, the customer page and the bulk importer. All of them go through the
// database function public.set_customer_opening_balances (see migration 20261021120000), which is the only thing
// allowed to write an opening balance into the udhaar ledger.

export type OpeningBalanceType = "owes" | "advance";

export type OpeningItem = {
  customerId: number;
  /** The customer's FULL opening balance: positive = customer owes the store, negative = store owes the customer. */
  amount: number;
  /** YYYY-MM-DD, optional, never in the future. Defaults to now. */
  asOf?: string | null;
  note?: string | null;
};

export type OpeningResult = {
  customerId: number;
  status: "set" | "unchanged" | "error";
  balance?: number;
  message?: string;
};

/** "owes" keeps the amount positive; "advance" (the store holds the customer's money) makes it negative. */
export function signedOpeningAmount(type: OpeningBalanceType, amount: number): number {
  const rounded = Math.round(amount * 100) / 100;
  return type === "advance" ? -rounded : rounded;
}

const RPC_BATCH = 200; // the function accepts at most 500 per call

export async function applyOpeningBalances(
  supabase: SupabaseClient,
  items: OpeningItem[],
): Promise<{ results: OpeningResult[]; error?: string }> {
  const results: OpeningResult[] = [];
  for (let i = 0; i < items.length; i += RPC_BATCH) {
    const batch = items.slice(i, i + RPC_BATCH);
    const { data, error } = await supabase.rpc("set_customer_opening_balances", {
      p_items: batch.map((b) => ({
        customer_id: b.customerId,
        amount: b.amount,
        as_of: b.asOf || null,
        note: b.note || null,
      })),
    });
    if (error || !Array.isArray(data)) {
      // The whole call failed (not allowed, network, ...): report every item of this batch and stop.
      const message = error?.message ?? "unexpected response";
      for (const b of batch) results.push({ customerId: b.customerId, status: "error", message });
      return { results, error: message };
    }
    for (const row of data as { customer_id: number | string; status: OpeningResult["status"]; balance?: number; message?: string }[]) {
      results.push({
        customerId: Number(row.customer_id),
        status: row.status,
        balance: row.balance,
        message: row.message,
      });
    }
  }
  return { results };
}
