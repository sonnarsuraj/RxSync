"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { phoneSchema, firstZodErrorCode } from "@/lib/validators";

const customerSchema = z.object({
  name: z.string().trim().min(1),
  phone: phoneSchema,
  address: z.string().trim().optional(),
  area: z.string().trim().optional(),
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
  const { data, error } = await supabase
    .from("customers")
    .insert({
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      area: parsed.data.area || null,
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

export type PaymentFormState = { error?: string; success?: boolean; fields?: any };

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

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated", fields };

  const { data: customer } = await supabase
    .from("customers")
    .select("store_id")
    .eq("id", customerId)
    .single();
  if (!customer) return { error: "saveFailed", fields };

  const { error } = await supabase.from("customer_credit_transactions").insert({
    store_id: customer.store_id,
    customer_id: customerId,
    type: "payment",
    amount: -parsed.data.amount,
    note: parsed.data.note || null,
    created_by: user.id,
  });

  if (error) return { error: "saveFailed", fields };

  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  return { success: true };
}
