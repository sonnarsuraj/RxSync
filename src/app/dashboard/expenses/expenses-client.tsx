"use client";

import { useState, useMemo } from "react";
import { Search, Download, Filter, Pencil, Wallet, ArrowUpRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { ExpenseFormDialog, CATEGORY_LABELS, type ExpenseRecord } from "./expense-form-dialog";
import { DeleteExpenseButton } from "./delete-expense-button";
import { usePagination } from "@/hooks/use-pagination";
import { formatVoucherDate, formatVoucherTime } from "@/lib/receipt-utils";
import { type ExpenseCategory } from "@/lib/validators";

export function ExpensesClient({
  expenses,
  canManage = true,
}: {
  expenses: ExpenseRecord[];
  canManage?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedMode, setSelectedMode] = useState<string>("all");

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const matchesSearch =
        e.title.toLowerCase().includes(search.toLowerCase()) ||
        (e.note && e.note.toLowerCase().includes(search.toLowerCase())) ||
        CATEGORY_LABELS[e.category]?.en.toLowerCase().includes(search.toLowerCase()) ||
        CATEGORY_LABELS[e.category]?.mr.toLowerCase().includes(search.toLowerCase());

      const matchesCategory = selectedCategory === "all" || e.category === selectedCategory;
      const matchesMode = selectedMode === "all" || e.payment_mode === selectedMode;

      return matchesSearch && matchesCategory && matchesMode;
    });
  }, [expenses, search, selectedCategory, selectedMode]);

  const totalFilteredAmount = useMemo(() => {
    return filteredExpenses.reduce((acc, curr) => acc + Number(curr.amount), 0);
  }, [filteredExpenses]);

  const {
    page,
    setPage,
    totalPages,
    totalItems,
    pageItems: pagedExpenses,
  } = usePagination(filteredExpenses, 25, `${search}|${selectedCategory}|${selectedMode}`);

  const handleExportCsv = () => {
    const headers = ["ID", "Title", "Category", "Category (Marathi)", "Amount (INR)", "Payment Mode", "Date", "Notes"];
    const rows = filteredExpenses.map((e) => [
      e.id,
      `"${e.title.replace(/"/g, '""')}"`,
      CATEGORY_LABELS[e.category]?.en || e.category,
      CATEGORY_LABELS[e.category]?.mr || "",
      e.amount.toFixed(2),
      e.payment_mode.toUpperCase(),
      new Date(e.expense_date).toISOString(),
      `"${(e.note || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `store_expenses_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Search and Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-0 flex-[1_1_18rem] lg:max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, note, or category..."
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && <ExpenseFormDialog />}
          <Button variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </Button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto pb-1">
        <Button
          variant={selectedCategory === "all" ? "default" : "outline"}
          size="sm"
          onClick={() => setSelectedCategory("all")}
          className="h-7 text-xs"
        >
          All Categories ({expenses.length})
        </Button>
        {Object.entries(CATEGORY_LABELS).map(([catKey, labels]) => {
          const count = expenses.filter((e) => e.category === catKey).length;
          if (count === 0 && selectedCategory !== catKey) return null;
          return (
            <Button
              key={catKey}
              variant={selectedCategory === catKey ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedCategory(catKey)}
              className="h-7 text-xs"
            >
              {labels.en} ({count})
            </Button>
          );
        })}
      </div>

      {/* Filtered Count & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={25}
          onPageChange={setPage}
          itemLabel="expenses"
          className="text-xs"
        />
        {totalPages === 1 ? (
          <span>
            Showing {filteredExpenses.length} of {expenses.length} expenses
          </span>
        ) : null}
        <span className="font-medium text-foreground">
          Total for selection: ₹{totalFilteredAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
        </span>
      </div>

      {/* Expenses Table */}
      <div className="@container/list rounded-lg border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Expense / Reason</th>
                <th className="hidden @3xl/list:table-cell px-4 py-3">Category</th>
                <th className="hidden @3xl/list:table-cell px-4 py-3">Paid Via</th>
                <th className="hidden @3xl/list:table-cell px-4 py-3">Date & Time</th>
                <th className="px-4 py-3 text-right">Amount</th>
                {canManage && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="py-12 text-center text-muted-foreground">
                    <p className="font-medium">No expenses found</p>
                    <p className="text-xs">Try adjusting your search or add a new store expense.</p>
                  </td>
                </tr>
              ) : (
                pagedExpenses.map((expense) => {
                  const catLabel = CATEGORY_LABELS[expense.category] || { en: expense.category, mr: "" };
                  const expDate = new Date(expense.expense_date);

                  return (
                    <tr key={expense.id} className="transition-colors hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{expense.title}</div>
                        {expense.note ? (
                          <div className="text-xs text-muted-foreground line-clamp-1">{expense.note}</div>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 @3xl/list:hidden">
                          <Badge variant="outline" className="text-[0.625rem] font-normal px-1.5 py-0">
                            {catLabel.en}
                          </Badge>
                          <Badge
                            variant={expense.payment_mode === "cash" ? "secondary" : "default"}
                            className="capitalize text-[0.625rem] px-1.5 py-0"
                          >
                            {expense.payment_mode}
                          </Badge>
                          <span className="text-[0.6875rem] text-muted-foreground">{formatVoucherDate(expDate)}</span>
                        </div>
                      </td>
                      <td className="hidden @3xl/list:table-cell px-4 py-3">
                        <Badge variant="outline" className="text-xs font-normal">
                          {catLabel.en} <span className="text-[0.625rem] text-muted-foreground ml-1">({catLabel.mr})</span>
                        </Badge>
                      </td>
                      <td className="hidden @3xl/list:table-cell px-4 py-3">
                        <Badge
                          variant={expense.payment_mode === "cash" ? "secondary" : "default"}
                          className="capitalize text-xs font-medium"
                        >
                          {expense.payment_mode}
                        </Badge>
                      </td>
                      <td className="hidden @3xl/list:table-cell px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        <div>{formatVoucherDate(expDate)}</div>
                        <div className="text-[0.6875rem] text-muted-foreground/70">{formatVoucherTime(expDate)}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-foreground">
                        ₹{Number(expense.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <ExpenseFormDialog
                              expense={expense}
                              trigger={
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              }
                            />
                            <DeleteExpenseButton
                              expenseId={expense.id}
                              title={expense.title}
                              amount={Number(expense.amount)}
                            />
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
