"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { snoozeRenewalReminders } from "@/lib/actions/admin-emails";

function inDays(days: number) {
  const d = new Date(Date.now() + 5.5 * 3600_000);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function SnoozeReminders({ storeId, snoozedUntil }: { storeId: number; snoozedUntil: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (until: string | null) =>
    start(async () => {
      const r = await snoozeRenewalReminders({ storeId, until });
      if (r.error) toast.error(r.error);
      else toast.success(until ? `Reminders snoozed until ${until}` : "Reminders resumed");
      router.refresh();
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={pending} />}>
        <BellOff className="mr-1.5 h-3.5 w-3.5" />
        {snoozedUntil ? `Snoozed until ${snoozedUntil}` : "Snooze reminders"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => set(inDays(3))}>For 3 days</DropdownMenuItem>
        <DropdownMenuItem onClick={() => set(inDays(7))}>For 7 days</DropdownMenuItem>
        <DropdownMenuItem onClick={() => set(inDays(14))}>For 14 days</DropdownMenuItem>
        {snoozedUntil ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => set(null)}>Resume reminders now</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
