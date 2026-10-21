import type { SupabaseClient } from "@supabase/supabase-js";

// Shared by the single-record forms, the party pages and the bulk importers. Customers go through
// public.set_customer_opening_balances and suppliers through public.set_supplier_opening_balances (migrations
// 20261021120000 / 20261021180000): the only things allowed to write an opening balance into a ledger.

export type OpeningBalanceType = "owes" | "advance";

export type OpeningItem = {
  /** The customer (or supplier) id. */
  customerId: number;
  /**
   * The FULL opening balance. Customers: positive = the customer owes the store, negative = the store owes them
   * (advance held). Suppliers: positive = the store owes the supplier, negative = the supplier owes the store.
   */
  amount: number;
  /** YYYY-MM-DD, optional, never in the future. Defaults to now. */
  asOf?: string | null;
  note?: string | null;
  /** The bulk import this belongs to, so the whole import can be undone later. */
  batchId?: string | null;
};

export type OpeningResult = {
  customerId: number;
  status: "set" | "unchanged" | "error";
  balance?: number;
  message?: string;
};

/** "owes" keeps the amount positive; "advance" (the other side holds money) makes it negative. */
export function signedOpeningAmount(type: OpeningBalanceType, amount: number): number {
  const rounded = Math.round(amount * 100) / 100;
  return type === "advance" ? -rounded : rounded;
}

const RPC_BATCH = 200; // the functions accept at most 500 per call

type Party = "customer" | "supplier";

async function applyParty(
  party: Party,
  supabase: SupabaseClient,
  items: OpeningItem[],
): Promise<{ results: OpeningResult[]; error?: string }> {
  const fn = party === "customer" ? "set_customer_opening_balances" : "set_supplier_opening_balances";
  const idKey = party === "customer" ? "customer_id" : "supplier_id";
  const results: OpeningResult[] = [];
  for (let i = 0; i < items.length; i += RPC_BATCH) {
    const batch = items.slice(i, i + RPC_BATCH);
    const { data, error } = await supabase.rpc(fn, {
      p_items: batch.map((b) => ({
        [idKey]: b.customerId,
        amount: b.amount,
        as_of: b.asOf || null,
        note: b.note || null,
        batch_id: b.batchId || null,
      })),
    });
    if (error || !Array.isArray(data)) {
      // The whole call failed (not allowed, network, ...): report every item of this batch and stop.
      const message = error?.message ?? "unexpected response";
      for (const b of batch) results.push({ customerId: b.customerId, status: "error", message });
      return { results, error: message };
    }
    for (const row of data as Record<string, unknown>[]) {
      results.push({
        customerId: Number(row[idKey]),
        status: row.status as OpeningResult["status"],
        balance: row.balance as number | undefined,
        message: row.message as string | undefined,
      });
    }
  }
  return { results };
}

export const applyOpeningBalances = (supabase: SupabaseClient, items: OpeningItem[]) => applyParty("customer", supabase, items);
export const applySupplierOpeningBalances = (supabase: SupabaseClient, items: OpeningItem[]) => applyParty("supplier", supabase, items);
