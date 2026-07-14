import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageIntro({
  eyebrow,
  title,
  description,
  action,
  icon,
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
    <section className={cn("hero-panel px-6 py-6 sm:px-8 sm:py-8", className)}>
      <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-3xl">
          {eyebrow ? (
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-primary/85">
              {eyebrow}
            </p>
          ) : null}
          <div className="flex items-start gap-4">
            {icon ? (
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-white/70 bg-white/80 text-primary shadow-sm">
                {icon}
              </div>
            ) : null}
            <div>
              <h1 className="font-heading text-3xl font-semibold tracking-[-0.04em] text-foreground sm:text-4xl">
                {title}
              </h1>
              {description ? (
                <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                  {description}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {action ? <div className="relative z-10 shrink-0">{action}</div> : null}
      </div>
    </section>
  );
}
