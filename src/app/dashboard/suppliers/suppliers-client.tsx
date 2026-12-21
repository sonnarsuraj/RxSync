"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search, Truck, Banknote } from "lucide-react";
import { SupplierRowActions } from "./supplier-row-actions";
import { RecordSupplierPaymentDialog } from "./record-supplier-payment-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCurrency, formatOptionalText } from "@/lib/utils";

type Supplier = {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  gst_no: string | null;
  address: string | null;
  payable_balance: number;
};

export function SuppliersClient({ suppliers, canEdit }: { suppliers: Supplier[]; canEdit: boolean }) {
  const t = useTranslations("Suppliers");
  const [search, setSearch] = useState("");
  const [byBalance, setByBalance] = useState(false);
  const [onlyDue, setOnlyDue] = useState(false);

  const q = search.trim().toLowerCase();
  const matching = q
    ? suppliers.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.contact_person ? s.contact_person.toLowerCase().includes(q) : false) ||
          (s.phone ? s.phone.toLowerCase().includes(q) : false) ||
          (s.gst_no ? s.gst_no.toLowerCase().includes(q) : false),
      )
    : suppliers;
  const due = onlyDue ? matching.filter((s) => s.payable_balance > 0) : matching;
  const filteredSuppliers = byBalance ? [...due].sort((a, b) => b.payable_balance - a.payable_balance) : due;

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <div className="relative w-full @xl/card-header:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, contact, phone, or GST..."
            className="pl-9"
          />
        </div>
        <div className="flex w-full flex-wrap gap-2">
          <button type="button" aria-pressed={byBalance} onClick={() => setByBalance((v) => !v)} className={cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium pointer-coarse:h-10", byBalance ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>
            {t("sortHighestBalance")}
          </button>
          <button type="button" aria-pressed={onlyDue} onClick={() => setOnlyDue((v) => !v)} className={cn("inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium pointer-coarse:h-10", onlyDue ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>
            {t("onlyWithBalance")}
          </button>
        </div>
      </CardHeader>
      <CardContent className="@container/list px-0">
        {search.trim() && (
          <p className="px-6 pb-3 pt-4 text-xs text-muted-foreground">
            Showing {filteredSuppliers.length} of {suppliers.length} suppliers matching &quot;{search}&quot;
          </p>
        )}
        {filteredSuppliers.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead className="hidden @4xl/list:table-cell">{t("contactPerson")}</TableHead>
                  <TableHead className="hidden @2xl/list:table-cell">{t("phone")}</TableHead>
                  <TableHead className="hidden @5xl/list:table-cell">{t("gstNo")}</TableHead>
                  <TableHead className="text-right">{t("outstandingBalance")}</TableHead>
                  {canEdit ? <TableHead className="sm:sticky sm:right-0 bg-card" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSuppliers.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">
                      <Link href={`/dashboard/suppliers/${supplier.id}`} className="hover:underline">
                        {supplier.name}
                      </Link>
                      {supplier.phone ? (
                        <a href={`tel:${supplier.phone}`} className="block py-1 text-xs font-normal text-muted-foreground @2xl/list:hidden">
                          {supplier.phone}
                        </a>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden @4xl/list:table-cell">{formatOptionalText(supplier.contact_person)}</TableCell>
                    <TableCell className="hidden @2xl/list:table-cell">
                      {supplier.phone ? (
                        <a
                          href={`tel:${supplier.phone}`}
                          className="hover:text-primary hover:underline"
                        >
                          {supplier.phone}
                        </a>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden @5xl/list:table-cell">{formatOptionalText(supplier.gst_no)}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold",
                        supplier.payable_balance > 0 ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {formatCurrency(supplier.payable_balance)}
                    </TableCell>
                    {canEdit ? (
                      <TableCell className="sm:sticky sm:right-0 bg-card text-right">
                        <div className="flex justify-end gap-2 items-center">
                          <RecordSupplierPaymentDialog
                            supplierId={supplier.id}
                            currentBalance={supplier.payable_balance}
                            trigger={
                              <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2 @lg/list:px-3" aria-label={t("recordPayment")} title={t("recordPayment")}>
                                <Banknote className="h-3.5 w-3.5" />
                                <span className="hidden @lg/list:inline">{t("recordPayment")}</span>
                              </Button>
                            }
                          />
                          <SupplierRowActions supplier={supplier} />
                        </div>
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
              <Truck className="h-10 w-10 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              {search.trim() ? "No suppliers match your search." : onlyDue ? t("nothingOwed") : t("noSuppliersYet")}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
