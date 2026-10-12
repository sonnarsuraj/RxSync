"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut, MonitorSmartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/actions/auth";
import { takeOverSession } from "@/lib/actions/sessions";

export function SessionConflictActions({
  endLabel,
  endingLabel,
  cancelLabel,
  failedLabel,
}: {
  endLabel: string;
  endingLabel: string;
  cancelLabel: string;
  failedLabel: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSigningOut, startSignOut] = useTransition();
  const [failed, setFailed] = useState(false);

  function takeOver() {
    setFailed(false);
    startTransition(async () => {
      const { status } = await takeOverSession();
      if (status === "ok") {
        router.replace("/dashboard");
      } else {
        setFailed(true);
      }
    });
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <Button type="button" onClick={takeOver} disabled={isPending || isSigningOut} loading={isPending} className="w-full gap-2">
        <MonitorSmartphone className="h-4 w-4" />
        {isPending ? endingLabel : endLabel}
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => startSignOut(() => signOut())}
        disabled={isPending || isSigningOut}
        className="w-full gap-2"
      >
        <LogOut className="h-4 w-4" />
        {cancelLabel}
      </Button>
      {failed ? <p className="text-xs text-destructive">{failedLabel}</p> : null}
    </div>
  );
}
