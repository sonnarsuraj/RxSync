"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { SupplierFormDialog } from "./supplier-form-dialog";
import { deleteSupplier } from "@/lib/actions/suppliers";

type Supplier = {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  gst_no: string | null;
  address: string | null;
};

export function SupplierRowActions({ supplier }: { supplier: Supplier }) {
  const t = useTranslations("Suppliers");
  const tCommon = useTranslations("Common");
  const [isPending, startTransition] = useTransition();
  const [editOpen, setEditOpen] = useState(false);

  function handleDelete() {
    if (!confirm(t("confirmDelete"))) return;
    startTransition(async () => {
      const result = await deleteSupplier(supplier.id);
      if (result.error) toast.error(t("errorDeleteFailed"));
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" disabled={isPending}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            {tCommon("edit")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={handleDelete}>
            {tCommon("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SupplierFormDialog supplier={supplier} open={editOpen} onOpenChange={setEditOpen} />
    </>
  );
}
