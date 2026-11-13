"use server";

import { formFields } from "@/lib/utils";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canSetOpeningBalance, canEditInventory } from "@/lib/auth/get-profile";
import { applySupplierOpeningBalances, signedOpeningAmount } from "@/lib/opening-balance";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { phoneSchema, gstinSchema, firstZodErrorCode } from "@/lib/validators";

const supplierSchema = z.object({
  name: z.string().trim().min(1),
  contactPerson: z.string().trim().optional(),
  phone: phoneSchema,
  gstNo: gstinSchema,
  address: z.string().trim().optional(),
});

export type SupplierFormState = {
  error?: string;
  success?: boolean | { id: number; name: string };
  /** The supplier was saved but its optional opening balance was not (it can be added from the supplier page). */
  balanceError?: string;
  fields?: Record<string, string>;
};

// Optional second step of "Add supplier": the money the store already owes this stockist from before RxSync.
const openingSchema = z.object({
  openingAmount: z.coerce.number().min(0).max(99999999.99).optional(),
  openingType: z.enum(["owes", "advance"]).default("owes"),
  openingAsOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  openingNote: z.string().trim().max(200).optional(),
});

function parseSupplierForm(formData: FormData) {
  return supplierSchema.safeParse({
    name: formData.get("name"),
    contactPerson: formData.get("contactPerson") || undefined,
    phone: formData.get("phone") || undefined,
    gstNo: formData.get("gstNo") || undefined,
    address: formData.get("address") || undefined,
  });
}

export async function createSupplier(
  _prevState: SupplierFormState,
  formData: FormData,
): Promise<SupplierFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseSupplierForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  // Validate the optional opening balance BEFORE creating anything, so a bad amount never leaves a half-saved supplier.
  const openingParsed = openingSchema.safeParse({
    openingAmount: formData.get("openingAmount") || undefined,
    openingType: formData.get("openingType") || undefined,
    openingAsOf: formData.get("openingAsOf") || undefined,
    openingNote: formData.get("openingNote") || undefined,
  });
  if (!openingParsed.success) return { error: "invalidOpeningBalance", fields };
  const opening = openingParsed.data;
  const wantsOpening = (opening.openingAmount ?? 0) > 0;
  if (wantsOpening) {
    const caller = await getCurrentProfile();
    if (!caller || !canSetOpeningBalance(caller.role)) return { error: "balanceNotAllowed", fields };
  }

  const supabase = await createClient();

  // Matching on name AND phone together — same reasoning as customers: a
  // shared phone number plus an exact name match is only ever the same
  // supplier entered twice, never a coincidence between two different ones.
  if (parsed.data.phone) {
    const { data: possibleDuplicate } = await supabase
      .from("suppliers")
      .select("id")
      .eq("phone", parsed.data.phone)
      .ilike("name", parsed.data.name)
      .maybeSingle();
    if (possibleDuplicate) return { error: "duplicateSupplier", fields };
  }

  const { data, error } = await supabase
    .from("suppliers")
    .insert({
      name: parsed.data.name,
      contact_person: parsed.data.contactPerson || null,
      phone: parsed.data.phone || null,
      gst_no: parsed.data.gstNo || null,
      address: parsed.data.address || null,
    })
    .select("id, name")
    .single();

  if (error || !data) return { error: "saveFailed", fields };

  let balanceError: string | undefined;
  if (wantsOpening) {
    const { results } = await applySupplierOpeningBalances(supabase, [
      {
        customerId: data.id,
        amount: signedOpeningAmount(opening.openingType, opening.openingAmount as number),
        asOf: opening.openingAsOf,
        note: opening.openingNote,
      },
    ]);
    if (results[0]?.status === "error") balanceError = "balanceSaveFailed";
  }

  revalidatePath("/dashboard/suppliers");
  revalidatePath("/dashboard/outstanding");
  return balanceError ? { success: data, balanceError } : { success: data };
}

const setOpeningSchema = z.object({
  amount: z.number().finite().min(0).max(99999999.99),
  type: z.enum(["owes", "advance"]),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
});

export type SetSupplierOpeningBalanceResult = { error?: string; balance?: number; unchanged?: boolean };

/**
 * Sets (or corrects) what the store already owed a supplier when it joined RxSync. "owes" = the store owes the
 * supplier (positive payable); "advance" = the supplier holds the store's advance / owes it money. The amount is the
 * WHOLE opening balance, so repeating the same value changes nothing; every change is a new ledger row plus an audit entry.
 */
export async function setSupplierOpeningBalance(
  supplierId: number,
  input: z.infer<typeof setOpeningSchema>,
): Promise<SetSupplierOpeningBalanceResult> {
  const parsed = setOpeningSchema.safeParse(input);
  if (!parsed.success || !Number.isInteger(supplierId)) return { error: "invalidOpeningBalance" };

  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canSetOpeningBalance(profile.role)) return { error: "balanceNotAllowed" };

  const supabase = await createClient();
  const { results } = await applySupplierOpeningBalances(supabase, [
    {
      customerId: supplierId,
      amount: signedOpeningAmount(parsed.data.type, parsed.data.amount),
      asOf: parsed.data.asOf,
      note: parsed.data.note,
    },
  ]);
  const r = results[0];
  if (!r || r.status === "error") return { error: "balanceSaveFailed" };

  revalidatePath("/dashboard/suppliers");
  revalidatePath(`/dashboard/suppliers/${supplierId}`);
  revalidatePath("/dashboard/outstanding");
  return { balance: r.balance, unchanged: r.status === "unchanged" };
}

export async function updateSupplier(
  supplierId: number,
  _prevState: SupplierFormState,
  formData: FormData,
): Promise<SupplierFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseSupplierForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
  const { error } = await supabase
    .from("suppliers")
    .update({
      name: parsed.data.name,
      contact_person: parsed.data.contactPerson || null,
      phone: parsed.data.phone || null,
      gst_no: parsed.data.gstNo || null,
      address: parsed.data.address || null,
    })
    .eq("id", supplierId);

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/suppliers");
  return { success: true };
}

export async function deleteSupplier(supplierId: number) {
  // Same roles the database allows (owner and pharmacist); checked here too so anyone else gets a clear error.
  const profile = await getCurrentProfile();
  if (!profile || !canEditInventory(profile.role)) return { error: "notAuthorized" };
  const supabase = await createClient();

  // supplier_payable_transactions cascades on supplier delete (purchases
  // themselves are ON DELETE RESTRICT and already block this, but a supplier
  // with only a manual ledger adjustment and no purchases yet has no such
  // protection) — deleting would silently erase the whole payable history
  // with nothing beyond a generic "delete this supplier?" confirmation.
  const { count } = await supabase
    .from("supplier_payable_transactions")
    .select("id", { count: "exact", head: true })
    .eq("supplier_id", supplierId);
  if (count && count > 0) {
    return { error: "hasLedgerHistory" };
  }

  const { error } = await supabase.from("suppliers").delete().eq("id", supplierId);
  revalidatePath("/dashboard/suppliers");
  return { error: error ? "deleteFailed" : undefined };
}

const supplierPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  note: z.string().trim().optional(),
  paymentMode: z.enum(["cash", "upi", "bank", "other"]).default("cash"),
});

export type SupplierPaymentFormState = { error?: string; success?: boolean; fields?: Record<string, string> };

export async function recordSupplierPayment(
  supplierId: number,
  _prevState: SupplierPaymentFormState,
  formData: FormData,
): Promise<SupplierPaymentFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = supplierPaymentSchema.safeParse({
    amount: formData.get("amount"),
    note: formData.get("note") || undefined,
    paymentMode: formData.get("paymentMode") || undefined,
  });
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const profile = await getCurrentProfile();
  if (!profile) return { error: "notAuthenticated", fields };
  // Paying a supplier is cash going out: owner, pharmacist or accountant only
  // (the supplier_payable_transactions insert policy enforces the same).
  if (!["owner", "pharmacist", "accountant"].includes(profile.role)) return { error: "notAuthorized", fields };

  const supabase = await createClient();
  const { data: supplier } = await supabase
    .from("suppliers")
    .select("store_id")
    .eq("id", supplierId)
    .single();
  if (!supplier || supplier.store_id !== profile.store_id) return { error: "saveFailed", fields };

  const row = {
    store_id: supplier.store_id,
    supplier_id: supplierId,
    type: "payment" as const,
    amount: -parsed.data.amount,
    note: parsed.data.note || null,
    created_by: profile.id,
  };
  let { error } = await supabase.from("supplier_payable_transactions").insert({ ...row, payment_mode: parsed.data.paymentMode });
  // The payment_mode column arrives with migration 20261102120000. Until it is applied, save the payment without it
  // rather than failing.
  if (error && /payment_mode/.test(error.message)) {
    ({ error } = await supabase.from("supplier_payable_transactions").insert(row));
  }

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/suppliers");
  revalidatePath(`/dashboard/suppliers/${supplierId}`);
  return { success: true };
}

export type SupplierPaymentOption = {
  id: number;
  name: string;
  phone: string | null;
  balance: number;
};

// Feeds the nav's quick-payment search dialog. Explicit store_id filter
// (not RLS-only) — see the equivalent gotcha already worked around in
// suppliers/page.tsx: without it, an impersonating platform_admin would see
// every store's suppliers mixed together.
export async function getSuppliersForPayment(): Promise<SupplierPaymentOption[]> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return [];

  const supabase = await createClient();
  const { data } = await fetchAllRows((from, to) =>
    supabase
      .from("suppliers")
      .select("id, name, phone, payable_balance")
      .eq("store_id", profile.store_id!)
      .order("name")
      .order("id")
      .range(from, to),
  );

  return data.map((s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone,
    balance: s.payable_balance,
  }));
}
