"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { updatePurchaseMetadata } from "@/lib/actions/purchases";

type Supplier = { id: number; name: string };

export function EditPurchaseDetailsDialog({
  purchaseId,
  supplierId,
  invoiceNumber,
  purchaseDate,
  open,
  onOpenChange,
}: {
  purchaseId: number;
  supplierId: number | null;
  invoiceNumber: string | null;
  purchaseDate: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Purchases");
  const tCommon = useTranslations("Common");
  const router = useRouter();

  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState(supplierId?.toString() ?? "");
  const [invoiceNumberValue, setInvoiceNumberValue] = useState(invoiceNumber ?? "");
  const [purchaseDateValue, setPurchaseDateValue] = useState(purchaseDate.slice(0, 10));
  const [pending, setPending] = useState(false);

  // Fetch-on-open must live in an effect watching `open`, not in the
  // Dialog's onOpenChange callback — that callback only fires for
  // interactions Base UI itself initiates (Escape, backdrop click, an
  // internal trigger). This dialog is opened externally (a row-actions
  // dropdown flipping the `open` prop), so onOpenChange never fires and a
  // fetch placed there never runs.
  useEffect(() => {
    if (!open || suppliers) return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("suppliers")
      .select("id, name")
      .order("name")
      .then(({ data }) => {
        if (!cancelled) setSuppliers(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, suppliers]);

  async function handleSave() {
    if (!selectedSupplierId) {
      toast.error(t("errorSelectSupplier"));
      return;
    }
    setPending(true);
    const result = await updatePurchaseMetadata({
      purchaseId,
      supplierId: parseInt(selectedSupplierId, 10),
      invoiceNumber: invoiceNumberValue || undefined,
      purchaseDate: purchaseDateValue,
    });
    setPending(false);
    if (result.error) {
      toast.error(t("errorSaveFailed"));
      return;
    }
    toast.success(t("detailsUpdated"));
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("editDetailsTitle")}</DialogTitle>
          <DialogDescription>{t("editDetailsDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-details-supplier">{t("supplier")}</Label>
            <Select value={selectedSupplierId} onValueChange={(v) => v && setSelectedSupplierId(v)}>
              <SelectTrigger id="edit-details-supplier">
                <SelectValue placeholder={t("selectSupplier")}>
                  {(value: string | null) => suppliers?.find((s) => s.id.toString() === value)?.name ?? t("selectSupplier")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(suppliers ?? []).map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id.toString()}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-details-invoice">{t("invoiceNumber")}</Label>
            <Input
              id="edit-details-invoice"
              value={invoiceNumberValue}
              onChange={(e) => setInvoiceNumberValue(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-details-date">{t("purchaseDate")}</Label>
            <Input
              id="edit-details-date"
              type="date"
              value={purchaseDateValue}
              onChange={(e) => setPurchaseDateValue(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          <Button type="button" onClick={handleSave} disabled={pending} loading={pending}>
            {pending ? tCommon("loading") : tCommon("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
