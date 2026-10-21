"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { applyOpeningBalances, type OpeningItem } from "@/lib/opening-balance";
import { logAuditEvent } from "@/lib/audit";
import { CUSTOMER_IMPORT_MAX_AMOUNT, PHONE_PATTERN, customerKey } from "@/lib/import/customer-import-fields";

// The browser sends the file in chunks (so a 3,000-customer register shows progress and a failure only costs one
// chunk). Every chunk is checked again here: the rows are the user's input, never trusted. Re-running a file is
// safe: customers that already exist (same name + phone) are not created again, and a balance that is already
// the same changes nothing.

const MAX = CUSTOMER_IMPORT_MAX_AMOUNT;
const rowSchema = z.object({
  rowNumber: z.number().int().min(1),
  name: z.string().trim().min(1).max(200),
  phone: z.string().regex(PHONE_PATTERN).nullable(),
  address: z.string().trim().max(500).nullable(),
  area: z.string().trim().max(200).nullable(),
  creditLimit: z.number().finite().min(0).max(MAX).nullable(),
  openingBalance: z.number().finite().min(-MAX).max(MAX).nullable(),
});
const inputSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(300),
  applyToExisting: z.boolean(),
  dryRun: z.boolean(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export type ImportChunkInput = z.input<typeof inputSchema>;
export type ImportRowResult = {
  rowNumber: number;
  /** created = a new customer (or, in a check run, one that would be); existing = already in the store. */
  outcome: "created" | "existing" | "invalid" | "failed";
  /** What happened to the opening balance. none = the row had no balance (or it was deliberately left alone). */
  balance: "set" | "unchanged" | "failed" | "none";
  code?: string;
};
export type ImportChunkResult = { error?: string; results: ImportRowResult[] };

export async function importCustomerChunk(input: ImportChunkInput): Promise<ImportChunkResult> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canSetOpeningBalance(profile.role)) return { error: "notAllowed", results: [] };
  const storeId = profile.store_id;

  const parsedInput = inputSchema.safeParse(input);
  if (!parsedInput.success) return { error: "invalidInput", results: [] };
  const { applyToExisting, dryRun, asOf } = parsedInput.data;

  const results: ImportRowResult[] = [];
  type Row = z.infer<typeof rowSchema>;
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const raw of parsedInput.data.rows) {
    const r = rowSchema.safeParse(raw);
    if (!r.success) {
      const rowNumber = Number((raw as { rowNumber?: unknown })?.rowNumber) || 0;
      results.push({ rowNumber, outcome: "invalid", balance: "none", code: "invalidInput" });
      continue;
    }
    const key = customerKey(r.data.phone, r.data.name);
    if (seen.has(key)) {
      results.push({ rowNumber: r.data.rowNumber, outcome: "invalid", balance: "none", code: "duplicateInFile" });
      continue;
    }
    seen.add(key);
    rows.push(r.data);
  }
  if (rows.length === 0) return { results };

  const supabase = await createClient();

  // ---- who already exists (same notion of "same customer" as the Add Customer form: name AND phone) ----
  const existing = new Map<string, number>(); // key -> customer id
  const phones = [...new Set(rows.map((r) => r.phone).filter((p): p is string => !!p))];
  if (phones.length > 0) {
    const { data, error } = await supabase
      .from("customers")
      .select("id, name, phone")
      .eq("store_id", storeId)
      .in("phone", phones)
      .order("id");
    if (error) return { error: "lookupFailed", results };
    for (const c of data ?? []) {
      const key = customerKey(c.phone, c.name);
      if (!existing.has(key)) existing.set(key, c.id);
    }
  }
  if (rows.some((r) => !r.phone)) {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase.from("customers").select("id, name").eq("store_id", storeId).is("phone", null).order("id").range(from, to),
    );
    if (error) return { error: "lookupFailed", results };
    for (const c of data) {
      const key = customerKey(null, c.name);
      if (!existing.has(key)) existing.set(key, c.id);
    }
  }

  const toCreate: Row[] = [];
  const existingRows: { row: Row; id: number }[] = [];
  for (const row of rows) {
    const id = existing.get(customerKey(row.phone, row.name));
    if (id !== undefined) existingRows.push({ row, id });
    else toCreate.push(row);
  }

  // ---- check only: report what would happen, write nothing ----
  if (dryRun) {
    // For customers that already exist, compare with the opening balance already on record so the review can say
    // "unchanged" instead of promising an update that would do nothing.
    const recorded = new Map<number, number>();
    const idsToCompare = existingRows.filter(({ row }) => applyToExisting && row.openingBalance !== null).map(({ id }) => id);
    if (idsToCompare.length > 0) {
      const { data, error } = await supabase
        .from("customer_credit_transactions")
        .select("customer_id, amount")
        .eq("store_id", storeId)
        .eq("is_opening", true)
        .in("customer_id", idsToCompare);
      if (error) return { error: "lookupFailed", results };
      for (const t of data ?? []) recorded.set(t.customer_id, Math.round(((recorded.get(t.customer_id) ?? 0) + Number(t.amount)) * 100) / 100);
    }
    for (const row of toCreate) {
      results.push({ rowNumber: row.rowNumber, outcome: "created", balance: row.openingBalance === null ? "none" : "set" });
    }
    for (const { row, id } of existingRows) {
      let balance: ImportRowResult["balance"] = "none";
      if (applyToExisting && row.openingBalance !== null) {
        balance = (recorded.get(id) ?? 0) === row.openingBalance ? "unchanged" : "set";
      }
      results.push({ rowNumber: row.rowNumber, outcome: "existing", balance });
    }
    return { results };
  }

  // ---- create the new customers (one insert: all of them or none of them) ----
  const createdIds = new Map<string, number>();
  if (toCreate.length > 0) {
    const { data, error } = await supabase
      .from("customers")
      .insert(
        toCreate.map((r) => ({
          store_id: storeId,
          name: r.name,
          phone: r.phone,
          address: r.address,
          area: r.area,
          credit_limit: r.creditLimit,
        })),
      )
      .select("id, name, phone");
    if (!error && data) for (const c of data) createdIds.set(customerKey(c.phone, c.name), c.id);
  }

  // ---- opening balances (new customers, plus existing ones when the user chose to update them) ----
  const items: (OpeningItem & { rowNumber: number })[] = [];
  const idByRow = new Map<number, number>();
  for (const row of toCreate) {
    const id = createdIds.get(customerKey(row.phone, row.name));
    if (id === undefined) continue;
    idByRow.set(row.rowNumber, id);
    if (row.openingBalance !== null) items.push({ rowNumber: row.rowNumber, customerId: id, amount: row.openingBalance, asOf });
  }
  for (const { row, id } of existingRows) {
    idByRow.set(row.rowNumber, id);
    if (applyToExisting && row.openingBalance !== null) items.push({ rowNumber: row.rowNumber, customerId: id, amount: row.openingBalance, asOf });
  }
  const balanceByCustomer = new Map<number, "set" | "unchanged" | "failed">();
  if (items.length > 0) {
    const { results: applied } = await applyOpeningBalances(supabase, items);
    for (const a of applied) balanceByCustomer.set(a.customerId, a.status === "error" ? "failed" : a.status);
  }

  for (const row of toCreate) {
    const id = idByRow.get(row.rowNumber);
    if (id === undefined) {
      results.push({ rowNumber: row.rowNumber, outcome: "failed", balance: "none", code: "saveFailed" });
      continue;
    }
    results.push({
      rowNumber: row.rowNumber,
      outcome: "created",
      balance: row.openingBalance === null ? "none" : (balanceByCustomer.get(id) ?? "failed"),
    });
  }
  for (const { row, id } of existingRows) {
    results.push({
      rowNumber: row.rowNumber,
      outcome: "existing",
      balance: applyToExisting && row.openingBalance !== null ? (balanceByCustomer.get(id) ?? "failed") : "none",
    });
  }

  const count = (pred: (r: ImportRowResult) => boolean) => results.filter(pred).length;
  await logAuditEvent({
    actorId: profile.id,
    storeId,
    action: "customer.import",
    details: {
      rows: rows.length,
      created: count((r) => r.outcome === "created"),
      existing: count((r) => r.outcome === "existing"),
      failed: count((r) => r.outcome === "failed"),
      balancesSet: count((r) => r.balance === "set"),
      applyToExisting,
    },
  });

  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/outstanding");
  revalidatePath("/dashboard");
  return { results };
}
