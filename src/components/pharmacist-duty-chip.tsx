import { UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** Plain presentational chip (usable from server or client code). */
export function PharmacistDutyChip({ label, name, regNo, className }: { label: string; name: string; regNo: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
        className,
      )}
    >
      <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">
        {label}: {name} · {regNo}
      </span>
    </span>
  );
}
