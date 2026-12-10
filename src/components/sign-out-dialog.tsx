"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { LogOut, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { signOut } from "@/lib/actions/auth";
import { clearNavBadgesCache } from "@/lib/use-nav-badges";
import { cn } from "@/lib/utils";

const HELD_BILLS_PREFIX = "rxsync_held_bills:";

// Held bills live in this browser (localStorage, one key per store). Signing out
// does not touch them, so the dialog just reassures the cashier they are safe.
function readHeldBillCount(): number {
  try {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(HELD_BILLS_PREFIX)) continue;
      const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(parsed)) total += parsed.length;
    }
    return total;
  } catch {
    return 0;
  }
}

// Staggered fade-up for the text and buttons (delays are inline so they don't
// depend on a utility class existing for every value).
const rise = "animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-300 motion-reduce:animate-none";

export function SignOutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Common");
  const tDesktop = useTranslations("Desktop");
  const [pending, startTransition] = useTransition();
  const [pendingOfflineBills, setPendingOfflineBills] = useState(0);

  useEffect(() => {
    if (!open) return;
    const rxDesktop = (window as unknown as {
      rxDesktop?: { isDesktop?: boolean; getStatus?: () => Promise<{ pendingBills: number }> };
    }).rxDesktop;
    if (!rxDesktop?.isDesktop || !rxDesktop.getStatus) return;
    let active = true;
    void rxDesktop.getStatus().then((s) => {
      if (active) setPendingOfflineBills(s.pendingBills ?? 0);
    });
    return () => {
      active = false;
    };
  }, [open]);
  // Only read when the dialog is open (never during server render).
  const heldBills = useMemo(() => (open ? readHeldBillCount() : 0), [open]);

  return (
    <Dialog
      open={open}
      // Once the sign-out has started, ignore Esc/outside clicks so it can't be half-cancelled.
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-w-[calc(100%-2rem)] gap-0 overflow-hidden p-0 text-center duration-200 data-open:slide-in-from-bottom-4 data-open:zoom-in-90 sm:max-w-sm"
      >
        <div className={cn("bg-gradient-to-b from-primary/10 via-primary/5 to-transparent px-6 pt-8 pb-2", pending && "rx-signout-busy")}>
          {/* Animated badge: two rings pulse outward, the icon nudges toward the exit. */}
          <div className="relative mx-auto flex size-20 items-center justify-center" aria-hidden>
            <span className="rx-signout-ring absolute inset-1 rounded-full bg-primary/25" />
            <span className="rx-signout-ring rx-signout-ring-delay absolute inset-1 rounded-full bg-primary/25" />
            <span className="relative flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)]">
              <LogOut className="rx-signout-icon size-6" />
            </span>
          </div>

          <DialogTitle className={cn(rise, "mt-5 text-xl")} style={{ animationDelay: "60ms" }}>
            {t("signOutConfirmTitle")}
          </DialogTitle>
          <DialogDescription className={cn(rise, "mx-auto mt-2 max-w-[18rem]")} style={{ animationDelay: "120ms" }}>
            {t("signOutConfirmText")}
          </DialogDescription>

          {pendingOfflineBills > 0 ? (
            <p
              className={cn(
                rise,
                "mx-auto mt-4 flex max-w-xs items-start gap-2 rounded-lg bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-left text-xs text-foreground",
              )}
              style={{ animationDelay: "180ms" }}
            >
              <Pause className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              <span>{tDesktop("signOutBlockedPending", { count: pendingOfflineBills })}</span>
            </p>
          ) : null}

          {heldBills > 0 ? (
            <p
              className={cn(
                rise,
                "mx-auto mt-4 flex max-w-xs items-start gap-2 rounded-lg bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-left text-xs text-foreground",
              )}
              style={{ animationDelay: "180ms" }}
            >
              <Pause className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
              <span>{t("signOutHeldBills", { count: heldBills })}</span>
            </p>
          ) : null}
        </div>

        <div className={cn(rise, "flex flex-col-reverse gap-2 px-6 pt-4 pb-5 sm:flex-row sm:justify-center")} style={{ animationDelay: "220ms" }}>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            className="sm:min-w-36"
          >
            {t("signOutStay")}
          </Button>
          <Button
            type="button"
            autoFocus
            disabled={pending || pendingOfflineBills > 0}
            loading={pending}
            onClick={() => {
              clearNavBadgesCache();
              startTransition(() => signOut());
            }}
            className="sm:min-w-36"
          >
            {pending ? t("signOutBusy") : t("signOut")}
          </Button>
        </div>
        <p className="pb-4 text-[0.6875rem] text-muted-foreground max-sm:hidden" aria-hidden>
          {t("signOutEscHint")}
        </p>
      </DialogContent>
    </Dialog>
  );
}
