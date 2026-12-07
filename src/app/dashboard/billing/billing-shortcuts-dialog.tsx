"use client";

import { useTranslations } from "next-intl";
import { Keyboard } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface BillingShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function BillingShortcutsDialog({
  open,
  onOpenChange,
}: BillingShortcutsDialogProps) {
  const t = useTranslations("Billing");

  const shortcuts = [
    { key: "F2 or /", label: t("keySearch") },
    { key: "F4", label: t("keySalt") },
    { key: "F8 / F9 or Ctrl+Enter", label: t("keyCheckout") },
    { key: "Alt + C", label: t("keyCustomer") },
    { key: "Alt + N", label: t("keyAddCustomer") },
    { key: "Alt + M", label: t("keyPaymentMode") },
    { key: "Alt + H", label: t("keyHoldBill") },
    { key: "Esc", label: t("keyEscape") },
    { key: "?", label: t("keyHelp") },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-primary" />
            {t("shortcutsTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("shortcutsDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 py-2">
          {shortcuts.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-xs"
            >
              <span className="font-medium text-foreground">{item.label}</span>
              <kbd className="shrink-0 rounded border border-border bg-background px-2 py-1 font-mono text-[0.6875rem] font-semibold text-foreground shadow-xs">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>

        <DialogFooter showCloseButton={false}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
