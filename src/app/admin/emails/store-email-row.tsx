"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { sendStoreSummary, updateStoreEmailSchedule } from "@/lib/actions/admin-emails";
import { timeLabel } from "@/lib/daily-summary/time";

const TIMES = Array.from({ length: 96 }, (_, i) => {
  const h = Math.floor(i / 4);
  const m = (i % 4) * 15;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
});

export function SendTimeSelect({ storeId, sendTime, paused }: { storeId: number; sendTime: string; paused: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const save = (nextTime: string, nextPaused: boolean) =>
    start(async () => {
      const r = await updateStoreEmailSchedule({ storeId, sendTime: nextTime, paused: nextPaused });
      if (r.error) toast.error(r.error);
      else toast.success(nextPaused !== paused ? (nextPaused ? "Paused for this store" : "Resumed for this store") : `Send time set to ${timeLabel(nextTime)}`);
      router.refresh();
    });

  return (
    <div className="flex items-center gap-3">
      <Select value={sendTime} onValueChange={(v) => v && v !== sendTime && save(v, paused)} disabled={pending}>
        <SelectTrigger className="h-8 w-[118px] text-xs">
          <SelectValue>{(v: string) => timeLabel(v)}</SelectValue>
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {TIMES.map((t) => (
            <SelectItem key={t} value={t} className="text-xs">
              {timeLabel(t)}
              {t < "12:00" ? <span className="ml-1 text-muted-foreground">(prev. day)</span> : null}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Admin pause: overrides the owner's setting">
        <Switch
          size="sm"
          checked={!paused}
          disabled={pending}
          onCheckedChange={(on) => {
            if (!on && !window.confirm("Pause this store's daily sales email? The owner and their extra recipients will get nothing until you resume it.")) return;
            save(sendTime, !on);
          }}
        />
        {paused ? "Paused" : "Active"}
      </label>
    </div>
  );
}

export function StoreSendMenu({ storeId, storeName }: { storeId: number; storeName: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const run = (day: "today" | "yesterday", toMe: boolean) => {
    if (!toMe && !window.confirm(`Email ${day}'s report to ${storeName}'s owner and recipients now?`)) return;
    start(async () => {
      const r = await sendStoreSummary({ storeId, day, toMe });
      if (r.error) toast.error(r.error);
      else toast.success(r.message ?? "Sent");
      router.refresh();
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="h-7 w-7" disabled={pending} title="Send" />}>
        <MoreHorizontal className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => run("today", true)}>Preview today → my inbox</DropdownMenuItem>
        <DropdownMenuItem onClick={() => run("yesterday", true)}>Preview yesterday → my inbox</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => run("today", false)}>Send today’s report to store</DropdownMenuItem>
        <DropdownMenuItem onClick={() => run("yesterday", false)}>Send yesterday’s report to store</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
