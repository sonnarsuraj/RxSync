import Link from "next/link";
import { cn } from "@/lib/utils";

/** Server-rendered segmented links (no client JS): e.g. 30 / 60 / 90 day selectors driven by a search param. */
export function PillLinks({
  options,
  active,
  ariaLabel,
}: {
  options: { value: string; label: string; href: string }[];
  active: string;
  ariaLabel: string;
}) {
  return (
    <nav aria-label={ariaLabel} className="inline-flex rounded-lg border border-border bg-card p-0.5">
      {options.map((o) => (
        <Link
          key={o.value}
          href={o.href}
          aria-current={o.value === active ? "page" : undefined}
          scroll={false}
          className={cn(
            "inline-flex min-h-10 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors sm:min-h-8",
            o.value === active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
