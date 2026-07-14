"use client";

import { useState } from "react";
import { formatCurrency } from "@/lib/utils";

type DayPoint = { label: string; date: string; total: number };

export function SalesTrendChart({ data }: { data: DayPoint[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((point) => point.total));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-40 items-end gap-2">
        {data.map((point, index) => {
          const heightPct = point.total > 0 ? Math.max(6, (point.total / max) * 100) : 3;
          const isHovered = hovered === index;

          return (
            <div
              key={point.date}
              className="relative flex flex-1 flex-col items-center gap-1.5"
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
            >
              {isHovered ? (
                <div className="absolute -top-8 z-10 rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background shadow-sm">
                  {formatCurrency(point.total)}
                </div>
              ) : null}
              <div className="flex h-32 w-full items-end">
                <div
                  className={`w-full rounded-t-[4px] transition-colors ${
                    point.total === 0
                      ? "bg-muted"
                      : isHovered
                        ? "bg-primary"
                        : "bg-primary/70"
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground">{point.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
