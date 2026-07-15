"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exitImpersonation } from "@/lib/actions/admin";

export function ImpersonationBanner() {
  const [isPending, startTransition] = useTransition();

  const handleExit = () => {
    startTransition(async () => {
      await exitImpersonation();
    });
  };

  return (
    <div className="bg-destructive/15 text-destructive border-b border-destructive/20 p-2 flex items-center justify-between px-4 sm:px-6 z-50 sticky top-0">
      <div className="flex items-center gap-2 text-sm font-medium">
        <span className="flex h-2 w-2 rounded-full bg-destructive animate-pulse" />
        You are currently impersonating this store. Actions you take will affect this store&apos;s real data.
      </div>
      <Button 
        variant="destructive" 
        size="sm" 
        className="h-8 gap-2"
        onClick={handleExit}
        disabled={isPending}
      >
        <LogOut className="h-4 w-4" />
        {isPending ? "Exiting..." : "Exit Impersonation"}
      </Button>
    </div>
  );
}
