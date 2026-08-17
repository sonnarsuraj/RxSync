"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { expenseSchema, firstZodErrorCode } from "@/lib/validators";

export type ExpenseFormState = {
  error?: string;
  success?: boolean;
  fields?: Record<string, any>;
};

export async function createExpense(
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));

  const parsed = expenseSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    amount: formData.get("amount"),
    paymentMode: formData.get("paymentMode") || "cash",
    expenseDate: formData.get("expenseDate") || new Date().toISOString(),
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated", fields };

  const { data: profile } = await supabase
    .from("profiles")
    .select("store_id")
    .eq("id", user.id)
    .single();

  if (!profile?.store_id) return { error: "storeNotFound", fields };

  const { error } = await supabase.from("expenses").insert({
    store_id: profile.store_id,
    title: parsed.data.title,
    category: parsed.data.category,
    amount: parsed.data.amount,
    payment_mode: parsed.data.paymentMode,
    expense_date: parsed.data.expenseDate,
    note: parsed.data.note || null,
    created_by: user.id,
  });

  if (error) {
    console.error("Failed to create expense:", error);
    return { error: "saveFailed", fields };
  }

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/gross-profit");
  return { success: true };
}

export async function updateExpense(
  expenseId: number,
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const rawFields = Object.fromEntries(formData.entries());
  const fields = Object.fromEntries(Object.entries(rawFields).filter(([k]) => !k.startsWith("$")));

  const parsed = expenseSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    amount: formData.get("amount"),
    paymentMode: formData.get("paymentMode") || "cash",
    expenseDate: formData.get("expenseDate") || new Date().toISOString(),
    note: formData.get("note") || undefined,
  });

  if (!parsed.success) {
    return { error: firstZodErrorCode(parsed.error), fields };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "notAuthenticated", fields };

  const { error } = await supabase
    .from("expenses")
    .update({
      title: parsed.data.title,
      category: parsed.data.category,
      amount: parsed.data.amount,
      payment_mode: parsed.data.paymentMode,
      expense_date: parsed.data.expenseDate,
      note: parsed.data.note || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", expenseId);

  if (error) {
    console.error("Failed to update expense:", error);
    return { error: "saveFailed", fields };
  }

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/gross-profit");
  return { success: true };
}

export async function deleteExpense(expenseId: number): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "notAuthenticated" };

  const { error } = await supabase.from("expenses").delete().eq("id", expenseId);
  if (error) {
    console.error("Failed to delete expense:", error);
    return { success: false, error: "deleteFailed" };
  }

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/gross-profit");
  return { success: true };
}
