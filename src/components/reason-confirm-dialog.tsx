"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * Shared confirm step for every correction that needs a written reason
 * (Cancel bill, Reverse payment). The reason is mandatory — it's what lands
 * in audit_logs and on the ledger row, so "why did this bill disappear"
 * always has an answer later.
 */
export function ReasonConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  successMessage,
  onConfirm,
}: {
  trigger: React.ReactElement;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  successMessage: string;
  onConfirm: (reason: string) => Promise<{ error?: string }>;
}) {
  const t = useTranslations("Corrections");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setReason("");
      setError(null);
    }
  }

  function handleConfirm() {
    if (!reason.trim()) {
      setError(t("errors.reasonRequired"));
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await onConfirm(reason.trim());
      if (res.error) {
        setError(t.has(`errors.${res.error}`) ? t(`errors.${res.error}`) : t("errors.saveFailed"));
        return;
      }
      toast.success(successMessage);
      handleOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className="w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Label htmlFor="correction-reason">{t("reasonLabel")}</Label>
          <Textarea
            id="correction-reason"
            value={reason}
            maxLength={300}
            placeholder={t("reasonPlaceholder")}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
          />
        </div>

        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={isPending}>
            {t("back")}
          </Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={isPending} loading={isPending}>
            {isPending ? t("working") : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
