"use client";

import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** The dashboard's slide-up panel: full width on a phone, a centred card on a bigger screen. */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="rx-theme mx-auto max-h-[88dvh] w-full gap-3 overflow-y-auto rounded-t-2xl border-border bg-card px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:max-w-lg"
      >
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />
        <SheetHeader className="gap-1 p-0 pr-8">
          <SheetTitle className="font-heading text-base font-semibold">{title}</SheetTitle>
          {description ? <SheetDescription className="text-xs">{description}</SheetDescription> : null}
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
