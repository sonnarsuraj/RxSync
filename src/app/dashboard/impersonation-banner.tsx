"use client";

import { useEffect, useState, useTransition } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exitImpersonation } from "@/lib/actions/admin";

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function ImpersonationBanner({ expiresAt }: { expiresAt: string | null }) {
  const [isPending, startTransition] = useTransition();
  // Initialize to null so initial SSR HTML and initial client hydration HTML are 100% identical,
  // preventing React hydration text mismatches caused by server vs client Date.now() diffs.
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  const handleExit = () => {
    startTransition(async () => {
      await exitImpersonation();
    });
  };

  // Impersonation is a real access grant to a store's live data — this session is
  // capped server-side (the cookie's own maxAge), so once the visible countdown hits
  // zero the next server request will already be logged out of impersonation; this
  // just proactively sends the admin back rather than waiting for them to click into
  // something that suddenly 404s/redirects mid-task.
  useEffect(() => {
    if (!expiresAt) return;
    const target = new Date(expiresAt).getTime();
    const tick = () => {
      const left = target - Date.now();
      setRemainingMs(left);
      if (left <= 0) {
        startTransition(async () => {
          await exitImpersonation();
        });
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  return (
    <div className="bg-destructive/15 text-destructive border-b border-destructive/20 p-2 flex items-center justify-between px-4 sm:px-6 z-50 sticky top-0">
      <div className="flex items-center gap-2 text-sm font-medium">
        <span className="flex h-2 w-2 rounded-full bg-destructive animate-pulse" />
        You are currently impersonating this store. Actions you take will affect this store&apos;s real data.
        {remainingMs !== null ? (
          <span className="font-mono text-xs opacity-80">({formatRemaining(remainingMs)} left)</span>
        ) : null}
      </div>
      <Button
        variant="destructive"
        size="sm"
        className="h-8 gap-2"
        onClick={handleExit}
        disabled={isPending} loading={isPending}>
        <LogOut className="h-4 w-4" />
        {isPending ? "Exiting..." : "Exit Impersonation"}
      </Button>
    </div>
  );
}
