"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/get-profile";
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
});

export type CustomerFormState = {
  error?: string;
  success?: boolean | { id: number; name: string; phone: string | null };
  fields?: any;
};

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
  });
}

export async function createCustomer(
  _prevState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));
  const parsed = parseCustomerForm(formData);
  if (!parsed.success) return { error: firstZodErrorCode(parsed.error), fields };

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
    })
    .select("id, name, phone")
    .single();

  if (error || !data) return { error: "saveFailed", fields };
  revalidatePath("/dashboard/customers");
  return { success: data };
}

export async function updateCustomer(
  customerId: number,
  _prevState: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  const rawFields = Object.fromEntries(formData.entries());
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
  fields?: any;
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
  const rawFields = Object.fromEntries(formData.entries());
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
  const { data } = await supabase
    .from("customers")
    .select("id, name, phone, credit_balance, credit_limit")
    .eq("store_id", profile.store_id)
    .eq("is_active", true)
    .order("name");

  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    balance: c.credit_balance,
    creditLimit: c.credit_limit === null ? null : Number(c.credit_limit),
  }));
}
