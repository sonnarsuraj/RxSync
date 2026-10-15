import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageIntro({
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", className)}>
      <div className="min-w-0 flex-1">
        {/* Visually hidden: AppHeader's sticky <h1> (via HeaderTitle) already shows this
            page's title. This h1 exists only so the page has exactly one real <h1> for
            accessibility/semantics, without rendering the title a second time on screen. */}
        <h1 className="sr-only">{title}</h1>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2 sm:justify-end">{action}</div> : null}
    </div>
  );
}

