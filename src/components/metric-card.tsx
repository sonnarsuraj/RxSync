import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  hint,
  tone = "default",
  onClick,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "warning" | "success" | "destructive";
  onClick?: () => void;
  className?: string;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "min-w-0 rounded-lg border border-border bg-card px-3 py-3 text-left transition-colors sm:px-4 sm:py-3.5",
        onClick && "cursor-pointer hover:border-primary/40",
        className
      )}
    >
      <p className="text-[11.5px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 truncate font-heading text-lg font-bold leading-tight sm:text-[22px]",
          tone === "warning" && "text-warning",
          tone === "success" && "text-success",
          tone === "destructive" && "text-destructive"
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block">{hint}</p> : null}
    </Comp>
  );
}
