"use client";

import { useState, useTransition } from "react";
import { UserCheck } from "lucide-react";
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
import { impersonateStore } from "@/lib/actions/admin";

const QUICK_REASONS = [
  "Customer asked for support",
  "Investigating a reported bug",
  "Onboarding / setup help",
  "Data correction requested by owner",
];

/**
 * Opening a store as its owner is support access to a customer's live data,
 * so it always needs a stated reason. The reason is written to the store's
 * audit log, which the owner can read in their own Activity Log.
 */
export function ImpersonateButton({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleConfirm = () => {
    if (reason.trim().length < 3) {
      setError("Please give a reason (min 3 characters).");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await impersonateStore(parseInt(storeId, 10), reason.trim());
      if (res?.error) setError(res.error);
    });
  };

  return (
    <>
      <Button variant="default" onClick={() => setOpen(true)} disabled={isPending} className="gap-2" loading={isPending}>
        <UserCheck className="h-4 w-4" />
        {isPending ? "Logging in..." : "Log in as Store"}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setReason("");
            setError(null);
          }
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Open this store as support</DialogTitle>
            <DialogDescription>
              You&apos;ll see the store exactly as its owner does for 30 minutes. The reason is recorded and shown to
              the owner in their Activity Log.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    reason === r ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <Input
              value={reason}
              maxLength={200}
              placeholder="Or type the reason / ticket reference"
              onChange={(e) => setReason(e.target.value)}
              autoFocus
            />
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={handleConfirm} disabled={isPending} loading={isPending}>
              {isPending ? "Opening..." : "Open store"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
