"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown, FileText, History, RotateCcw } from "lucide-react";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { formatIstDateTime } from "@/lib/sale-edit";

export type SaleRevisionChange = {
  medicine_name: string;
  batch_no: string;
  old_qty: number | null;
  new_qty: number | null;
  old_free: number | null;
  new_free: number | null;
  old_disc: number | null;
  new_disc: number | null;
};

export type SaleRevision = {
  id: number;
  revision_no: number;
  edited_at: string;
  edited_by: string | null;
  reason: string;
  before_total: number;
  after_total: number;
  before_amount_paid: number;
  after_amount_paid: number;
  changes: SaleRevisionChange[];
  before_snapshot: {
    kind?: string;
    payment_mode?: string;
    customer_id?: number | null;
    after?: { payment_mode?: string; customer_id?: number | null };
  } | null;
};

export type SaleReturnItem = {
  quantity: number;
  sale_item_id: number;
};

export type SaleReturn = {
  id: number;
  return_number: string;
  return_date: string;
  total_refund: number;
  sale_return_items: SaleReturnItem[];
};

export function InvoiceNotices({
  revisions,
  editCount,
  lastEditedAt,
  editorNames,
  customerNames,
  modeLabels,
  saleReturns,
  originalTotal,
  totalRefunded,
  netAfterReturns,
  itemNames,
  className,
}: {
  revisions: SaleRevision[] | null;
  editCount: number;
  lastEditedAt: string | null;
  editorNames: Record<string, string>;
  customerNames: Record<number, string>;
  modeLabels: Record<string, string>;
  saleReturns: SaleReturn[] | null;
  originalTotal: number;
  totalRefunded: number;
  netAfterReturns: number;
  itemNames: Record<number, string>;
  className?: string;
}) {
  const tEdit = useTranslations("EditBill");
  const [editsOpen, setEditsOpen] = useState(false);
  const [returnsOpen, setReturnsOpen] = useState(false);

  const hasEdits = revisions && revisions.length > 0;
  const hasReturns = saleReturns && saleReturns.length > 0;

  if (!hasEdits && !hasReturns) return null;

  const describeChange = (c: SaleRevisionChange) => {
    const extras = (free: number | null, disc: number | null) =>
      [
        free ? tEdit("history.freeSuffix", { free }) : null,
        disc ? tEdit("history.discSuffix", { disc }) : null,
      ]
        .filter(Boolean)
        .join(", ");
    const withExtras = (qty: number | null, free: number | null, disc: number | null) => {
      const extra = extras(free, disc);
      return extra ? `${qty} (${extra})` : String(qty);
    };
    if (c.old_qty === null) {
      return tEdit("history.lineAdded", {
        name: c.medicine_name,
        qty: withExtras(c.new_qty, c.new_free, c.new_disc),
      });
    }
    if (c.new_qty === null) {
      return tEdit("history.lineRemoved", {
        name: c.medicine_name,
        qty: withExtras(c.old_qty, c.old_free, c.old_disc),
      });
    }
    return tEdit("history.lineChanged", {
      name: c.medicine_name,
      from: withExtras(c.old_qty, c.old_free, c.old_disc),
      to: withExtras(c.new_qty, c.new_free, c.new_disc),
    });
  };

  const customerLabel = (id?: number | null) =>
    id == null ? tEdit("history.walkIn") : customerNames[id] ?? "—";

  return (
    <div className={cn("space-y-3 print:hidden", className)}>
      {/* --- RETURNS NOTICE --- */}
      {hasReturns && (
        <div
          id="invoice-returns-notice"
          className="overflow-hidden rounded-xl border border-warning/30 bg-card text-foreground shadow-xs transition-all"
        >
          {/* Header ribbon (interactive accordion trigger) */}
          <button
            type="button"
            onClick={() => setReturnsOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-warning/5 sm:p-3.5"
            aria-expanded={returnsOpen}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning">
                <RotateCcw className="size-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-heading font-semibold text-sm text-foreground">
                    Returns against this bill
                  </span>
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning">
                    {saleReturns.length} {saleReturns.length === 1 ? "credit note" : "credit notes"}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Total refund:{" "}
                  <span className="font-semibold text-destructive">
                    -{formatCurrency(totalRefunded)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Net Amount
                </span>
                <span className="font-heading font-bold text-sm sm:text-base text-foreground">
                  {formatCurrency(netAfterReturns)}
                </span>
              </div>
              <div
                className={cn(
                  "flex size-7 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground transition-transform duration-200",
                  returnsOpen && "rotate-180"
                )}
              >
                <ChevronDown className="size-4" />
              </div>
            </div>
          </button>

          {/* Collapsible details */}
          {returnsOpen && (
            <div className="border-t border-border/60 bg-warning/5 p-3 sm:p-4 space-y-3">
              <div className="space-y-2">
                {saleReturns.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card p-2.5 text-xs shadow-2xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/dashboard/credit-notes/sale/${r.id}`}
                          className="font-semibold text-primary hover:underline flex items-center gap-1"
                        >
                          <FileText className="size-3.5" />
                          <span>{r.return_number}</span>
                        </Link>
                        <span className="text-muted-foreground">· {formatDate(r.return_date)}</span>
                      </div>
                      <p className="text-muted-foreground mt-0.5">
                        {r.sale_return_items
                          .map(
                            (ri) =>
                              `${itemNames[ri.sale_item_id] ?? "Item"} × ${ri.quantity}`
                          )
                          .join(", ")}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-destructive text-sm">
                      -{formatCurrency(Number(r.total_refund))}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between border-t border-border/60 pt-2.5 text-xs">
                <span className="text-muted-foreground">
                  Original: {formatCurrency(originalTotal)} · Less returns: -{formatCurrency(totalRefunded)}
                </span>
                <div className="font-semibold text-foreground">
                  Net bill amount: <span className="font-bold">{formatCurrency(netAfterReturns)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- EDIT HISTORY NOTICE --- */}
      {hasEdits && (
        <div
          id="invoice-edits-notice"
          className="overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-xs transition-all"
        >
          {/* Header ribbon (interactive accordion trigger) */}
          <button
            type="button"
            onClick={() => setEditsOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-muted/30 sm:p-3.5"
            aria-expanded={editsOpen}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <History className="size-4" />
              </div>
              <div className="min-w-0">
                <span className="font-heading font-semibold text-sm text-foreground">
                  {tEdit("history.title")}
                </span>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {tEdit("history.editedTimes", {
                    count: editCount,
                    date: lastEditedAt ? formatIstDateTime(lastEditedAt) : "—",
                  })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {revisions[0]?.reason && (
                <span className="hidden md:inline-block max-w-[260px] truncate text-xs italic text-muted-foreground">
                  “{revisions[0].reason}”
                </span>
              )}
              <div
                className={cn(
                  "flex size-7 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground transition-transform duration-200",
                  editsOpen && "rotate-180"
                )}
              >
                <ChevronDown className="size-4" />
              </div>
            </div>
          </button>

          {/* Collapsible details */}
          {editsOpen && (
            <div className="border-t border-border/60 bg-muted/20 p-3 sm:p-4 space-y-3">
              <ul className="space-y-3 text-xs text-foreground">
                {revisions.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-lg border border-border/60 bg-card p-3 shadow-2xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-medium">
                      <span className="text-foreground font-semibold">
                        {tEdit("history.revision", { no: r.revision_no })}
                      </span>
                      <span className="text-muted-foreground text-[11px]">
                        {formatIstDateTime(r.edited_at)} ·{" "}
                        {tEdit("history.by", {
                          name: editorNames[r.edited_by ?? ""] ?? "—",
                        })}
                      </span>
                    </div>

                    {r.reason && (
                      <div className="rounded-md border-l-2 border-primary bg-muted/40 px-2.5 py-1.5 text-xs italic text-foreground">
                        “{r.reason}”
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {tEdit("history.totalChange", {
                          from: formatCurrency(Number(r.before_total)),
                          to: formatCurrency(Number(r.after_total)),
                        })}
                      </span>
                      {Number(r.before_amount_paid) !== Number(r.after_amount_paid) ? (
                        <span>
                          ·{" "}
                          {tEdit("history.paidChange", {
                            from: formatCurrency(Number(r.before_amount_paid)),
                            to: formatCurrency(Number(r.after_amount_paid)),
                          })}
                        </span>
                      ) : null}
                    </div>

                    {r.before_snapshot?.kind === "payment" && (
                      <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-0.5">
                        {r.before_snapshot.payment_mode !==
                        r.before_snapshot.after?.payment_mode ? (
                          <li>
                            {tEdit("history.modeChange", {
                              from: modeLabels[r.before_snapshot.payment_mode ?? ""] ?? "—",
                              to: modeLabels[r.before_snapshot.after?.payment_mode ?? ""] ?? "—",
                            })}
                          </li>
                        ) : null}
                        {(r.before_snapshot.customer_id ?? null) !==
                        (r.before_snapshot.after?.customer_id ?? null) ? (
                          <li>
                            {tEdit("history.customerChange", {
                              from: customerLabel(r.before_snapshot.customer_id),
                              to: customerLabel(r.before_snapshot.after?.customer_id),
                            })}
                          </li>
                        ) : null}
                      </ul>
                    )}

                    {r.changes.length > 0 && (
                      <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-0.5">
                        {r.changes.map((c, i) => (
                          <li key={i}>{describeChange(c)}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
