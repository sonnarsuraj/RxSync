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

  const q = search.trim().toLowerCase();
  const filteredSuppliers = q
    ? suppliers.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.contact_person ? s.contact_person.toLowerCase().includes(q) : false) ||
          (s.phone ? s.phone.toLowerCase().includes(q) : false) ||
          (s.gst_no ? s.gst_no.toLowerCase().includes(q) : false),
      )
    : suppliers;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <div className="relative sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, contact, phone, or GST..."
            className="pl-9"
          />
        </div>
      </CardHeader>
      <CardContent className="px-0">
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
                  <TableHead>{t("contactPerson")}</TableHead>
                  <TableHead>{t("phone")}</TableHead>
                  <TableHead>{t("gstNo")}</TableHead>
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
                    </TableCell>
                    <TableCell>{formatOptionalText(supplier.contact_person)}</TableCell>
                    <TableCell>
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
                    <TableCell>{formatOptionalText(supplier.gst_no)}</TableCell>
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
                              <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2 sm:px-3">
                                <Banknote className="h-3.5 w-3.5" />
                                <span>{t("recordPayment")}</span>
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
              {search.trim() ? "No suppliers match your search." : t("noSuppliersYet")}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
