import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  hint,
  icon,
  iconTone,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  iconTone?: string;
  className?: string;
}) {
  return (
    <Card className={cn("metric-panel border-0", className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
        <div className="space-y-2">
          <CardTitle className="text-[0.72rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            {label}
          </CardTitle>
          <div className="font-heading text-3xl font-semibold tracking-[-0.05em] text-foreground">
            {value}
          </div>
        </div>
        {icon ? (
          <div
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/70 bg-white/80 text-primary shadow-sm",
              iconTone,
            )}
          >
            {icon}
          </div>
        ) : null}
      </CardHeader>
      {hint ? (
        <CardContent className="pt-1 text-xs leading-5 text-muted-foreground">{hint}</CardContent>
      ) : null}
    </Card>
  );
}
