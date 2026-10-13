"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resolveErrorLog } from "@/lib/actions/error-log";

export function ResolveErrorButton({ id }: { id: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      disabled={isPending}
      loading={isPending}
      onClick={() =>
        startTransition(async () => {
          const res = await resolveErrorLog(id);
          if (res.error) toast.error(res.error);
          else router.refresh();
        })
      }
    >
      Resolve
    </Button>
  );
}
