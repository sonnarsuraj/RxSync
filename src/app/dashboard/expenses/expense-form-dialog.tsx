"use client";

import { useActionState, useEffect, useState } from "react";
import { Plus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createExpense, updateExpense, type ExpenseFormState } from "@/lib/actions/expenses";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/validators";
import { useAutoClose } from "@/hooks/use-auto-close";

export const CATEGORY_LABELS: Record<ExpenseCategory, { en: string; mr: string }> = {
  rent: { en: "Shop Rent", mr: "दुकान भाडे" },
  salary: { en: "Staff Salary / Advance", mr: "पगार / उचल" },
  electricity: { en: "Electricity & Utilities", mr: "लाईट बिल" },
  tea_refreshment: { en: "Tea & Refreshments", mr: "चहा / नाश्ता" },
  freight: { en: "Freight & Transport", mr: "माल वाहतूक खर्च" },
  packaging: { en: "Packaging & Bags", mr: "पॅकिंग / पिशव्या" },
  maintenance: { en: "Store Maintenance", mr: "दुरुस्ती / स्वच्छता" },
  tax: { en: "Taxes & Municipal", mr: "कर / पालिकेची पावती" },
  other: { en: "Other Miscellaneous", mr: "इतर किरकोळ खर्च" },
};

const EXPENSE_CATEGORY_ITEMS = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, `${CATEGORY_LABELS[c].en} (${CATEGORY_LABELS[c].mr})`]));

export type ExpenseRecord = {
  id: number;
  title: string;
  category: ExpenseCategory;
  amount: number;
  payment_mode: "cash" | "upi" | "card" | "credit";
  expense_date: string;
  note: string | null;
};

const initialState: ExpenseFormState = {};

export function ExpenseFormDialog({
  expense,
  trigger,
}: {
  expense?: ExpenseRecord;
  trigger?: React.ReactElement;
}) {
  const isEditing = !!expense;
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category || "tea_refreshment");
  const [paymentMode, setPaymentMode] = useState<string>(expense?.payment_mode || "cash");

  const action = isEditing ? updateExpense.bind(null, expense.id) : createExpense;
  const [state, formAction, pending] = useActionState(action, initialState);

  useAutoClose(state, () => {
    setOpen(false);
  });

  // category/paymentMode are lifted state in this always-mounted component
  // (the rest of the form uses defaultValue and Base UI unmounts
  // DialogContent's children on close, so those reset naturally) — without
  // this, reopening "Add Expense" after a successful save still showed the
  // previous entry's category/payment mode, silently mis-categorizing
  // whatever got saved next. Reset on *open*, not on close, so it's
  // covered no matter how the previous session ended (save, cancel, Escape).
  useEffect(() => {
    if (!open) return;
    // Deferred past a microtask boundary, not called synchronously in the
    // effect body — same react-hooks/set-state-in-effect fix already
    // established elsewhere in this codebase for this exact pattern.
    queueMicrotask(() => {
      setCategory(expense?.category || "tea_refreshment");
      setPaymentMode(expense?.payment_mode || "cash");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense?.id]);

  const defaultDate = expense?.expense_date
    ? new Date(expense.expense_date).toISOString().slice(0, 16)
    // eslint-disable-next-line react-hooks/purity -- the default time must be current whenever the dialog renders; freezing it at mount would show a stale time on a long-open page
    : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? (
        <DialogTrigger render={trigger} />
      ) : (
        <DialogTrigger
          render={
            <Button className="gap-2 shadow-sm">
              <Plus className="h-4 w-4" />
              <span>Add Expense</span>
            </Button>
          }
        />
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <form action={formAction} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{isEditing ? "Edit Expense" : "Record Store Expense (दुकान खर्च)"}</DialogTitle>
            <DialogDescription>
              {isEditing
                ? "Update the details of this recorded expense."
                : "Log daily shop running expenses to track exact Net Profit."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="title">Expense Title / Reason *</Label>
            <Input
              id="title"
              name="title"
              defaultValue={expense?.title || ""}
              placeholder="e.g. August Shop Rent, Staff Tea, Light Bill"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="category">Category *</Label>
              <Select items={EXPENSE_CATEGORY_ITEMS} value={category} onValueChange={(v) => v && setCategory(v as ExpenseCategory)}>
                <SelectTrigger id="category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {CATEGORY_LABELS[cat].en} ({CATEGORY_LABELS[cat].mr})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="category" value={category} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="amount">Amount (₹) *</Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                defaultValue={expense?.amount || ""}
                placeholder="₹ 0.00"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="paymentMode">Paid Via *</Label>
              <Select items={{ "cash": "Cash (गल्ला / काउंटर रोख)", "upi": "UPI (GPay / PhonePe / QR)", "card": "Bank / Card", "credit": "Credit / Payable (बाकी)" }} value={paymentMode} onValueChange={(val) => val && setPaymentMode(val as typeof paymentMode)}>
                <SelectTrigger id="paymentMode" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash (गल्ला / काउंटर रोख)</SelectItem>
                  <SelectItem value="upi">UPI (GPay / PhonePe / QR)</SelectItem>
                  <SelectItem value="card">Bank / Card</SelectItem>
                  <SelectItem value="credit">Credit / Payable (बाकी)</SelectItem>
                </SelectContent>
              </Select>
              <input type="hidden" name="paymentMode" value={paymentMode} />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="expenseDate">Date & Time *</Label>
              <Input
                id="expenseDate"
                name="expenseDate"
                type="datetime-local"
                defaultValue={defaultDate}
                required
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="note">Notes / Reference (Optional)</Label>
            <Textarea
              id="note"
              name="note"
              defaultValue={expense?.note || ""}
              placeholder="e.g. Paid by Ramesh, Receipt #104, UPI Ref 402910..."
              rows={2}
            />
          </div>

          {state.error ? (
            <p className="text-xs font-medium text-destructive" role="alert">
              Failed to save expense. Please check the fields and try again.
            </p>
          ) : null}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} loading={pending}>
              {pending ? "Saving..." : isEditing ? "Update Expense" : "Record Expense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
