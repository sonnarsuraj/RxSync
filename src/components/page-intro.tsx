import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageIntro({
  title,
  description,
  action,
  backHref,
  backLabel,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  backHref?: string;
  backLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", className)}>
      <div className="min-w-0 flex-1">
        {backHref ? (
          <Link
            href={backHref}
            className="group mb-1.5 inline-flex min-h-[36px] sm:min-h-0 items-center gap-1.5 rounded-md px-1.5 py-1 -ml-1.5 text-xs sm:text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors hover:bg-muted/60 active:scale-95 touch-manipulation"
          >
            <ArrowLeft className="size-4 shrink-0 transition-transform group-hover:-translate-x-0.5" />
            <span>{backLabel ?? "Back"}</span>
          </Link>
        ) : null}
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

