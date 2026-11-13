"use server";

import { formFields } from "@/lib/utils";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, canManageExpenses } from "@/lib/auth/get-profile";
import { expenseSchema, firstZodErrorCode } from "@/lib/validators";

export type ExpenseFormState = {
  error?: string;
  success?: boolean;
  fields?: Record<string, string>;
};

export async function createExpense(
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const rawFields = formFields(formData);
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

  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { error: "storeNotFound", fields };
  if (!canManageExpenses(profile.role)) return { error: "saveFailed", fields };

  const supabase = await createClient();
  const { error } = await supabase.from("expenses").insert({
    store_id: profile.store_id,
    title: parsed.data.title,
    category: parsed.data.category,
    amount: parsed.data.amount,
    payment_mode: parsed.data.paymentMode,
    expense_date: parsed.data.expenseDate,
    note: parsed.data.note || null,
    created_by: profile.id,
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
  const rawFields = formFields(formData);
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

  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { error: "notAuthenticated", fields };
  if (!canManageExpenses(profile.role)) return { error: "saveFailed", fields };

  const supabase = await createClient();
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
    .eq("id", expenseId)
    .eq("store_id", profile.store_id);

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
  const profile = await getCurrentProfile();
  if (!profile?.store_id) return { success: false, error: "notAuthenticated" };
  if (!canManageExpenses(profile.role)) return { success: false, error: "deleteFailed" };

  const supabase = await createClient();
  const { error } = await supabase.from("expenses").delete().eq("id", expenseId).eq("store_id", profile.store_id);
  if (error) {
    console.error("Failed to delete expense:", error);
    return { success: false, error: "deleteFailed" };
  }

  revalidatePath("/dashboard/expenses");
  revalidatePath("/dashboard/daily-collection");
  revalidatePath("/dashboard/gross-profit");
  return { success: true };
}
