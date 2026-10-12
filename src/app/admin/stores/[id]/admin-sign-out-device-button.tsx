"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminSignOutDevice } from "@/lib/actions/sessions";

export function AdminSignOutDeviceButton({ sessionId }: { sessionId: string }) {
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
          const res = await adminSignOutDevice(sessionId);
          if (res.error) {
            toast.error(res.error);
          } else {
            toast.success("Device signed out");
            router.refresh();
          }
        })
      }
    >
      Sign out
    </Button>
  );
}
