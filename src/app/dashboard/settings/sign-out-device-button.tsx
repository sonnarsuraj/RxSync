"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { signOutDevice } from "@/lib/actions/sessions";

export function SignOutDeviceButton({
  sessionId,
  label,
  successLabel,
  failedLabel,
}: {
  sessionId: string;
  label: string;
  successLabel: string;
  failedLabel: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={isPending}
      loading={isPending}
      onClick={() =>
        startTransition(async () => {
          const res = await signOutDevice(sessionId);
          if (res.error) {
            toast.error(failedLabel);
          } else {
            toast.success(successLabel);
            router.refresh();
          }
        })
      }
    >
      {label}
    </Button>
  );
}
