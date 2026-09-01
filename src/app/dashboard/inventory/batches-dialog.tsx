"use client";

import { useEffect, useState } from "react";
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
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;

  // Fetch-on-open must live in an effect watching `open`, not in the Dialog's
  // onOpenChange callback — that callback only fires for interactions Base UI
  // itself initiates (Escape, backdrop click, an internal trigger). When this
  // dialog is opened externally (a row-actions dropdown flipping the `open`
  // prop), onOpenChange never fires, so a fetch placed there never runs.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supabase = createClient();
    supabase
      .from("medicine_batches")
      .select("id, batch_no, expiry_date, quantity_on_hand")
      .eq("medicine_id", medicineId)
      .order("expiry_date")
      .then(({ data }) => {
        if (!cancelled) setBatches(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, medicineId]);

  // Derived, not stored: loading is exactly "dialog open, fetch not back yet."
  const loading = open && batches === null;

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      // Force a refetch next open — quantities may have changed since.
      setBatches(null);
    }
  }

  const today = new Date();
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent className="flex flex-col max-h-[85vh] w-[95vw] sm:max-w-xl p-0 gap-0 overflow-hidden">
        <div className="flex flex-col gap-1.5 p-5 sm:p-6 pb-4 border-b border-border bg-card shrink-0 pr-12">
          <DialogHeader>
            <DialogTitle>{t("batchesTitle")}</DialogTitle>
            <DialogDescription>{medicineName}</DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
