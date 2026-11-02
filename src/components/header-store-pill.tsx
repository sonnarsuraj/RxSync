"use client";

import { useState } from "react";
import Link from "next/link";
import { Store, ShieldCheck, Settings, FileText, ChevronDown, CheckCircle2, Sparkles } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SubscriptionDisplay } from "@/lib/subscription-status";
import { cn } from "@/lib/utils";

interface HeaderStorePillProps {
  storeName: string;
  role?: string;
  storeId?: number | null;
  subscription?: SubscriptionDisplay | null;
}

export function HeaderStorePill({
  storeName,
  role = "owner",
  storeId,
  subscription,
}: HeaderStorePillProps) {
  const [open, setOpen] = useState(false);

  const roleLabel = role === "owner" ? "Store Owner" : role === "pharmacist" ? "Pharmacist" : "Staff";
  // SubscriptionDisplay has planLabel ("Pro" / "Free"); there is no tierLabel, which failed the type-check and the build.
  const planLabel = subscription ? subscription.planLabel : "Active Store";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="hidden lg:inline-flex items-center gap-2 rounded-xl border border-border/80 bg-card/80 px-2.5 py-1 text-xs font-semibold text-foreground shadow-2xs hover:bg-muted/70 hover:border-border transition-all cursor-pointer select-none"
        aria-label={`Store: ${storeName}. Click for pharmacy details.`}
      >
        <div className="flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Store className="size-3" aria-hidden="true" />
        </div>
        <span className="max-w-[12rem] truncate font-medium">{storeName}</span>
        
        {/* Subtle status indicator */}
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
          <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span>Counter Active</span>
        </span>

        <ChevronDown className={cn("size-3 text-muted-foreground transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </PopoverTrigger>

      <PopoverContent align="start" className="w-80 p-0 shadow-lg border-border/90">
        <div className="p-3.5 border-b border-border bg-muted/30">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Pharmacy Counter</p>
              <h4 className="font-heading text-sm font-bold text-foreground truncate mt-0.5">{storeName}</h4>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-3" />
              {planLabel}
            </span>
          </div>

          <div className="mt-2.5 flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="rounded bg-background px-1.5 py-0.5 border border-border/60 font-medium">
              Role: {roleLabel}
            </span>
            {storeId ? (
              <span className="text-[10px] text-muted-foreground/80 font-mono">ID: #{storeId}</span>
            ) : null}
          </div>
        </div>

        {/* Quick Hub Navigation Links */}
        <div className="p-1.5 flex flex-col gap-0.5 text-xs">
          <Link
            href="/dashboard/settings"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-foreground hover:bg-muted transition-colors"
          >
            <Settings className="size-3.5 text-muted-foreground" />
            <div className="flex-1 min-w-0">
              <p className="font-medium leading-none">Store Settings</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Bill header, GSTIN, Drug License numbers</p>
            </div>
          </Link>

          <Link
            href="/dashboard/compliance"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-foreground hover:bg-muted transition-colors"
          >
            <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            <div className="flex-1 min-w-0">
              <p className="font-medium leading-none">Statutory & Registers</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Schedule H1, Fridge logs, Narcotic register</p>
            </div>
          </Link>

          <Link
            href="/dashboard/digest"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-foreground hover:bg-muted transition-colors"
          >
            <FileText className="size-3.5 text-muted-foreground" />
            <div className="flex-1 min-w-0">
              <p className="font-medium leading-none">Daily Store Digest</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">Today vs last week, counter anomaly audit</p>
            </div>
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
