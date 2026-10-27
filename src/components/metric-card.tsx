import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  hint,
  hintOnMobile = false,
  tone = "default",
  onClick,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  /** Show the small caption under the value on phones too (hidden below sm by default to keep tiles compact). */
  hintOnMobile?: boolean;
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
      <p className="text-[0.71875rem] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 truncate font-heading text-lg font-bold leading-tight sm:text-[1.375rem]",
          tone === "warning" && "text-warning",
          tone === "success" && "text-success",
          tone === "destructive" && "text-destructive"
        )}
      >
        {value}
      </p>
      {hint ? <p className={cn("mt-0.5 text-[0.6875rem] leading-snug text-muted-foreground", !hintOnMobile && "hidden sm:block")}>{hint}</p> : null}
    </Comp>
  );
}
