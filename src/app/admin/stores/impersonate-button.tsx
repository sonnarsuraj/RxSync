"use client";

import { useTransition } from "react";
import { UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { impersonateStore } from "@/lib/actions/admin";

export function ImpersonateButton({ storeId }: { storeId: string }) {
  const [isPending, startTransition] = useTransition();

  const handleImpersonate = () => {
    startTransition(async () => {
      await impersonateStore(parseInt(storeId, 10));
    });
  };

  return (
    <Button 
      variant="default" 
      onClick={handleImpersonate} 
      disabled={isPending}
      className="gap-2"
    >
      <UserCheck className="h-4 w-4" />
      {isPending ? "Logging in..." : "Log in as Store"}
    </Button>
  );
}
