"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/client";

type Batch = {
  id: number;
  batch_no: string;
  expiry_date: string;
  quantity_on_hand: number;
};

export function BatchesDialog({
  medicineId,
  medicineName,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  medicineId: number;
  medicineName: string;
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("Inventory");
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;

  async function handleOpenChange(nextOpen: boolean) {
    (setControlledOpen ?? setInternalOpen)(nextOpen);
    if (!nextOpen) {
      // Force a refetch next open — quantities may have changed since.
      setBatches(null);
      return;
    }
    if (batches) return;
    setLoading(true);
    const supabase = createClient();
    const { data } = await supabase
      .from("medicine_batches")
      .select("id, batch_no, expiry_date, quantity_on_hand")
      .eq("medicine_id", medicineId)
      .order("expiry_date");
    setBatches(data ?? []);
    setLoading(false);
  }

  const today = new Date();
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("batchesTitle")}</DialogTitle>
          <DialogDescription>{medicineName}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : batches && batches.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("batchNo")}</TableHead>
                  <TableHead>{t("expiryDate")}</TableHead>
                  <TableHead>{t("quantity")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batches.map((batch) => {
                  const expiry = new Date(batch.expiry_date);
                  const isExpired = expiry < today;
                  const isExpiringSoon = !isExpired && expiry <= in30Days;
                  return (
                    <TableRow key={batch.id}>
                      <TableCell>{batch.batch_no}</TableCell>
                      <TableCell>
                        {expiry.toLocaleDateString()}{" "}
                        {isExpired ? (
                          <Badge variant="destructive">{t("expired")}</Badge>
                        ) : isExpiringSoon ? (
                          <Badge variant="secondary">{t("expiringSoon")}</Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>{batch.quantity_on_hand}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("noBatchesYet")}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
