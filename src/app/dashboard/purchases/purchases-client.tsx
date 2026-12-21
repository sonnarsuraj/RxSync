"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search, ShoppingCart } from "lucide-react";
import { PurchaseRowActions } from "./purchase-row-actions";
import { usePagination } from "@/hooks/use-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatDate, formatOptionalText } from "@/lib/utils";

type Purchase = {
  id: number;
  purchase_date: string;
  invoice_number: string | null;
  total: number;
  supplier_id: string | null;
  suppliers: { name: string } | null;
};

export function PurchasesClient({ purchases, canEdit }: { purchases: Purchase[]; canEdit: boolean }) {
  const t = useTranslations("Purchases");
  const [search, setSearch] = useState("");

  const q = search.trim().toLowerCase();
  const filteredPurchases = q
    ? purchases.filter(
        (p) =>
          (p.suppliers?.name ? p.suppliers.name.toLowerCase().includes(q) : false) ||
          (p.invoice_number ? p.invoice_number.toLowerCase().includes(q) : false),
      )
    : purchases;

  const {
    page,
    setPage,
    totalPages,
    totalItems,
    pageItems: pagedPurchases,
  } = usePagination(filteredPurchases, 25, q);

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <div className="flex w-full flex-wrap items-center gap-3 @3xl/card-header:w-auto">
          <PaginationBar
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={25}
            onPageChange={setPage}
            itemLabel="purchases"
          />
          <div className="relative w-full @3xl/card-header:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by supplier or invoice number..."
              className="pl-9"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-0">
        {search.trim() && (
          <p className="px-6 pb-3 pt-4 text-xs text-muted-foreground">
            Showing {filteredPurchases.length} of {purchases.length} purchases matching &quot;{search}&quot;
          </p>
        )}
        {filteredPurchases.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("supplier")}</TableHead>
                  <TableHead>{t("invoiceNumber")}</TableHead>
                  <TableHead>{t("total")}</TableHead>
                  {canEdit ? <TableHead className="sm:sticky sm:right-0 bg-card" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedPurchases.map((purchase) => (
                  <TableRow key={purchase.id}>
                    <TableCell>{formatDate(purchase.purchase_date)}</TableCell>
                    <TableCell>
                      {purchase.supplier_id && purchase.suppliers?.name ? (
                        <Link
                          href={`/dashboard/suppliers/${purchase.supplier_id}`}
                          className="text-primary hover:underline"
                        >
                          {purchase.suppliers.name}
                        </Link>
                      ) : (
                        formatOptionalText(purchase.suppliers?.name)
                      )}
                    </TableCell>
                    <TableCell>
                      <Link href={`/dashboard/purchases/${purchase.id}/edit`} className="hover:underline">
                        {formatOptionalText(purchase.invoice_number)}
                      </Link>
                    </TableCell>
                    <TableCell>{formatCurrency(purchase.total)}</TableCell>
                    {canEdit ? (
                      <TableCell className="sm:sticky sm:right-0 bg-card">
                        <PurchaseRowActions
                          purchaseId={purchase.id}
                          supplierId={purchase.supplier_id ? Number(purchase.supplier_id) : null}
                          invoiceNumber={purchase.invoice_number}
                          purchaseDate={purchase.purchase_date}
                        />
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-4 px-4 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-muted">
              <ShoppingCart className="h-10 w-10 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              {search.trim() ? "No purchases match your search." : t("noPurchasesYet")}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
