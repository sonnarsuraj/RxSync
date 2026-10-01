"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * Confirmation for actions that hit a whole pharmacy at once (suspend, plan
 * change, close, delete): the admin must type the store's exact name, the
 * way GitHub guards repo deletion — so a mis-click on the wrong row in a
 * long list can't take down the wrong customer.
 */
export function ConfirmByNameDialog({
  open,
  onOpenChange,
  storeName,
  title,
  description,
  confirmLabel,
  destructive = true,
  requireReason = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeName: string;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  requireReason?: boolean;
  onConfirm: (args: { confirmName: string; reason: string }) => Promise<{ error?: string } | void>;
}) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const nameOk = typed.trim() === storeName.trim();
  const reasonOk = !requireReason || reason.trim().length >= 3;

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setTyped("");
      setReason("");
      setError(null);
    }
  }

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const res = await onConfirm({ confirmName: typed.trim(), reason: reason.trim() });
      if (res && res.error) {
        setError(res.error);
        return;
      }
      handleOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {requireReason ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confirm-reason" className="text-xs font-bold">Reason</Label>
              <Textarea id="confirm-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirm-name" className="text-xs">
              Type <span className="font-bold text-foreground">{storeName}</span> to confirm
            </Label>
            <Input
              id="confirm-name"
              value={typed}
              autoComplete="off"
              onChange={(e) => setTyped(e.target.value)}
              onPaste={(e) => e.preventDefault()}
            />
          </div>
        </div>

        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={handleConfirm}
            disabled={!nameOk || !reasonOk || isPending} loading={isPending}>
            {isPending ? "Working..." : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
