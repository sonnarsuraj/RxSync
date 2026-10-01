"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CalendarClock } from "lucide-react";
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
import { extendTrial } from "@/lib/actions/admin";
import { formatDate } from "@/lib/utils";

const PRESET_DAYS = [7, 14, 30, 90];

export function ExtendTrialDialog({
  storeId,
  storeName,
  currentTrialEndsAt,
  open,
  onOpenChange,
}: {
  storeId: string;
  storeName: string;
  currentTrialEndsAt: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [customDays, setCustomDays] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleExtend(days: number) {
    if (!days || days <= 0) {
      toast.error("Enter a positive number of days.");
      return;
    }
    startTransition(async () => {
      try {
        const { newTrialEndsAt } = await extendTrial(storeId, days);
        toast.success(`Trial for ${storeName} extended to ${formatDate(newTrialEndsAt)}.`);
        onOpenChange(false);
        setCustomDays("");
        window.location.reload();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not extend the trial. Please try again.");
      }
    });
  }

  const isExpired = currentTrialEndsAt ? new Date(currentTrialEndsAt) < new Date() : false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            Extend trial
          </DialogTitle>
          <DialogDescription>
            {storeName}
            {currentTrialEndsAt ? (
              <>
                {" — "}
                {isExpired ? (
                  <span className="text-destructive">trial expired {formatDate(currentTrialEndsAt)}</span>
                ) : (
                  <>currently ends {formatDate(currentTrialEndsAt)}</>
                )}
              </>
            ) : (
              " — not currently on a trial"
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <Label>Quick extend</Label>
          <div className="grid grid-cols-4 gap-2">
            {PRESET_DAYS.map((days) => (
              <Button
                key={days}
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => handleExtend(days)}
              >
                +{days}d
              </Button>
            ))}
          </div>

          <Label htmlFor="customDays" className="mt-2">Custom (days)</Label>
          <div className="flex gap-2">
            <Input
              id="customDays"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={customDays}
              onChange={(e) => setCustomDays(e.target.value)}
              placeholder="e.g. 45"
            />
            <Button
              type="button"
              disabled={isPending || !customDays}
              onClick={() => handleExtend(Number(customDays))} loading={isPending}>
              {isPending ? "Extending..." : "Extend"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {isExpired || !currentTrialEndsAt
              ? "Extends starting from today."
              : "Adds on top of the current trial end date."}
          </p>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
