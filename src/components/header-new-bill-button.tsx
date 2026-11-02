"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function HeaderNewBillButton() {
  const pathname = usePathname();
  const isBilling = pathname === "/dashboard/billing";

  return (
    <Link
      href="/dashboard/billing"
      className={cn(
        "hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all active:scale-95 whitespace-nowrap",
        isBilling
          ? "border border-primary/30 bg-primary/10 text-primary cursor-default"
          : "bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs cursor-pointer",
      )}
      title="Create New Bill (Counter POS Shortcut: Alt + C to select customer)"
    >
      <Plus className="size-3.5" aria-hidden="true" />
      <span>{isBilling ? "Billing Active" : "New Bill"}</span>
      {!isBilling && (
        <kbd className="hidden lg:inline-flex rounded bg-primary-foreground/20 px-1 py-0.2 text-[9px] font-mono leading-tight">
          Alt+N
        </kbd>
      )}
    </Link>
  );
}

