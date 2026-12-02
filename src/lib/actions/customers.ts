"use server";

import { formFields } from "@/lib/utils";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentProfile, canSetOpeningBalance } from "@/lib/auth/get-profile";
import { applyOpeningBalances, signedOpeningAmount } from "@/lib/opening-balance";
import { phoneSchema, firstZodErrorCode } from "@/lib/validators";

const customerSchema = z.object({
  name: z.string().trim().min(1),
  phone: phoneSchema,
  address: z.string().trim().optional(),
  area: z.string().trim().optional(),
  gstNumber: z.string().trim().max(20).optional(),
  fssaiNumber: z.string().trim().max(20).optional(),
  // GSTIN stored upper-case without spaces so the state code (first two
  // digits) reliably drives IGST vs CGST+SGST on bills.
  drugLicenseNo: z.string().trim().max(120).optional(),
  creditLimit: z.coerce.number().min(0).max(99999999.99).optional(),
  // Health profile (all optional). Only written when the form actually carries the fields.
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  allergies: z.string().trim().max(500).optional(),
  conditions: z.string().trim().max(500).optional(),
  profileNotes: z.string().trim().max(1000).optional(),
});

export type CustomerFormState = {
  error?: string;
  /** On create: the new customer, with credit_balance = what they owe right after any opening balance (0 without). */
  success?: boolean | { id: number; name: string; phone: string | null; credit_balance?: number };
  /** Set when the customer was saved but the optional opening balance could not be (the user can add it from the customer page). */
  balanceError?: string;
  fields?: Record<string, string>;
};

// Optional second step of "Add customer": udhaar the customer already owes (or an advance they hold) from before
// they came onto RxSync.
const openingSchema = z.object({
  openingAmount: z.coerce.number().min(0).max(99999999.99).optional(),
  openingType: z.enum(["owes", "advance"]).default("owes"),
  openingAsOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  openingNote: z.string().trim().max(200).optional(),
});

function parseCustomerForm(formData: FormData) {
  return customerSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone") || undefined,
    address: formData.get("address") || undefined,
    area: formData.get("area") || undefined,
    gstNumber: formData.get("gstNumber") || undefined,
    fssaiNumber: formData.get("fssaiNumber") || undefined,
    drugLicenseNo: formData.get("drugLicenseNo") || undefined,
    creditLimit: formData.get("creditLimit") || undefined,
    dateOfBirth: formData.get("dateOfBirth") || undefined,
    allergies: formData.get("allergies") || undefined,
    conditions: formData.get("conditions") || undefined,
    profileNotes: formData.get("profileNotes") || undefined,
  });
}

/** The health-profile columns, only when the submitted form has those fields (other callers leave them untouched). */
function profileColumns(formData: FormData, data: z.infer<typeof customerSchema>) {
  if (!formData.has("allergies") && !formData.has("dateOfBirth")) return {};
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const dob = data.dateOfBirth && data.dateOfBirth <= today && data.dateOfBirth >= "1900-01-01" ? data.dateOfBirth : null;
  return {
    date_of_birth: dob,
    allergies: data.allergies || null,
    conditions: data.conditions || null,
    profile_notes: data.profileNotes || null,
  };
}

export async function createCustomer(
  _prevState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseCustomerForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  // Validate the optional opening balance BEFORE creating anything, so a bad amount never leaves a half-saved customer.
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

  // Matching on name AND phone together (not name alone — common names like
  // "Ramesh Kumar" can genuinely belong to different people) is a
  // false-positive-free duplicate signal: two rows this ends up flat-out
  // rejecting could only be the same person entered twice, since it needs an
  // exact phone match too, never just a coincidental name.
  if (parsed.data.phone) {
    const { data: possibleDuplicate } = await supabase
      .from("customers")
      .select("id")
      .eq("phone", parsed.data.phone)
      .ilike("name", parsed.data.name)
      .maybeSingle();
    if (possibleDuplicate) return { error: "duplicateCustomer", fields };
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      area: parsed.data.area || null,
      gst_number: parsed.data.gstNumber ? parsed.data.gstNumber.replace(/\s/g, "").toUpperCase() : null,
      fssai_number: parsed.data.fssaiNumber || null,
      drug_license_no: parsed.data.drugLicenseNo || null,
      credit_limit: parsed.data.creditLimit ?? null,
      ...profileColumns(formData, parsed.data),
    })
    .select("id, name, phone")
    .single();

  if (error || !data) return { error: "saveFailed", fields };

  let balanceError: string | undefined;
  // What they owe now: 0 for a new customer unless the opening balance below lands (Billing shows it as their khata).
  let creditBalance = 0;
  if (wantsOpening) {
    const { results } = await applyOpeningBalances(supabase, [
      {
        customerId: data.id,
        amount: signedOpeningAmount(opening.openingType, opening.openingAmount as number),
        asOf: opening.openingAsOf,
        note: opening.openingNote,
      },
    ]);
    if (results[0]?.status === "error") balanceError = "balanceSaveFailed";
    else if (results[0]?.balance != null && Number.isFinite(Number(results[0].balance))) creditBalance = Number(results[0].balance);
  }

  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/outstanding");
  revalidatePath("/dashboard");
  const created = { ...data, credit_balance: creditBalance };
  return balanceError ? { success: created, balanceError } : { success: created };
}

const setOpeningSchema = z.object({
  amount: z.number().finite().min(0).max(99999999.99),
  type: z.enum(["owes", "advance"]),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
});

export type SetOpeningBalanceResult = { error?: string; balance?: number; unchanged?: boolean };

/**
 * Sets (or corrects) a customer's opening balance: the udhaar they already had when they joined. The amount is the
 * whole opening balance, not an addition, so running it twice with the same value changes nothing. Every change is a
 * new ledger row plus an audit entry; nothing is ever overwritten.
 */
export async function setCustomerOpeningBalance(
  customerId: number,
  input: z.infer<typeof setOpeningSchema>,
): Promise<SetOpeningBalanceResult> {
  const parsed = setOpeningSchema.safeParse(input);
  if (!parsed.success || !Number.isInteger(customerId)) return { error: "invalidOpeningBalance" };

  const profile = await getCurrentProfile();
  if (!profile?.store_id || !canSetOpeningBalance(profile.role)) return { error: "balanceNotAllowed" };

  const supabase = await createClient();
  const { results } = await applyOpeningBalances(supabase, [
    {
      customerId,
      amount: signedOpeningAmount(parsed.data.type, parsed.data.amount),
      asOf: parsed.data.asOf,
      note: parsed.data.note,
    },
  ]);
  const r = results[0];
  if (!r || r.status === "error") return { error: "balanceSaveFailed" };

  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  revalidatePath("/dashboard/outstanding");
  revalidatePath("/dashboard");
  return { balance: r.balance, unchanged: r.status === "unchanged" };
}

export async function updateCustomer(
  customerId: number,
  _prevState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseCustomerForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      area: parsed.data.area || null,
      gst_number: parsed.data.gstNumber ? parsed.data.gstNumber.replace(/\s/g, "").toUpperCase() : null,
      fssai_number: parsed.data.fssaiNumber || null,
      drug_license_no: parsed.data.drugLicenseNo || null,
      credit_limit: parsed.data.creditLimit ?? null,
      ...profileColumns(formData, parsed.data),
    })
    .eq("id", customerId);

  if (error) return { error: "saveFailed", fields };
  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  return { success: true };
}

const paymentSchema = z.object({
  amount: z.coerce.number().positive(),
  note: z.string().trim().optional(),
});

export type PaymentFormState = {
  error?: string;
  success?: boolean;
  fields?: Record<string, string>;
  transactionId?: number;
  customerId?: number;
  amount?: number;
  note?: string;
};

export async function recordPayment(
  customerId: number,
  _prevState: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const rawFields = formFields(formData);
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = paymentSchema.safeParse({
    amount: formData.get("amount"),
    note: formData.get("note") || undefined,
  });
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

  const profile = await getCurrentProfile();
  if (!profile) return { error: "notAuthenticated", fields };

  const supabase = await createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("store_id")
    .eq("id", customerId)
    .single();
  if (!customer || customer.store_id !== profile.store_id) return { error: "saveFailed", fields };

  const { data: insertedTx, error } = await supabase
    .from("customer_credit_transactions")
    .insert({
      store_id: customer.store_id,
      customer_id: customerId,
      type: "payment",
      amount: -parsed.data.amount,
      note: parsed.data.note || null,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (error || !insertedTx) return { error: "saveFailed", fields };

  // A payment settles the customer's pending promises to pay, oldest first (best effort).
  try {
    const { data: pending } = await supabase
      .from("customer_promises")
      .select("id, promised_amount")
      .eq("store_id", customer.store_id)
      .eq("customer_id", customerId)
      .eq("status", "pending")
      .order("promised_on")
      .order("id");
    let left = parsed.data.amount;
    const kept: number[] = [];
    for (const p of pending ?? []) {
      const need = Number(p.promised_amount);
      if (left + 0.005 < need) break;
      left -= need;
      kept.push(p.id as number);
    }
    if (kept.length > 0) {
      await supabase
        .from("customer_promises")
        .update({ status: "kept", resolved_at: new Date().toISOString() })
        .eq("store_id", customer.store_id)
        .in("id", kept);
      revalidatePath("/dashboard/customers/promises");
    }
  } catch {
    // ignore: the payment itself is already recorded
  }

  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  return {
    success: true,
    transactionId: insertedTx.id,
    customerId,
    amount: parsed.data.amount,
    note: parsed.data.note || undefined,
  };
}

export type CustomerPaymentOption = {
  id: number;
  name: string;
  phone: string | null;
  balance: number;
  creditLimit: number | null;
};

// Feeds the nav's quick-payment search dialog. Explicit store_id filter
// (not RLS-only) — see the equivalent gotcha already worked around in
// customers/page.tsx: without it, an impersonating platform_admin would see
// every store's customers mixed together.
export async function getCustomersForPayment(): Promise<CustomerPaymentOption[]> {
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return [];

  const supabase = await createClient();
  const { data } = await fetchAllRows((from, to) =>
    supabase
      .from("customers")
      .select("id, name, phone, credit_balance, credit_limit")
      .eq("store_id", profile.store_id!)
      .eq("is_active", true)
      .order("name")
      .order("id")
      .range(from, to),
  );

  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    balance: c.credit_balance,
    creditLimit: c.credit_limit === null ? null : Number(c.credit_limit),
  }));
}
