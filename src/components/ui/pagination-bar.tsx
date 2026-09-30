"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A single, compact inline pagination control (item range + prev/next).
 * Designed to slot into an existing toolbar/footer row rather than add a
 * new section — renders nothing when everything already fits on one page.
 *
 * Supports two modes: `onPageChange` for client-managed pagination over an
 * already-fetched array, or `hrefForPage` for server-driven pages that
 * paginate via a `?page=` searchParam (real navigation, no client state).
 */
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  hrefForPage,
  itemLabel = "items",
  className,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange?: (page: number) => void;
  hrefForPage?: (page: number) => string;
  itemLabel?: string;
  className?: string;
}) {
  if (totalItems <= pageSize) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <div className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <span className="whitespace-nowrap">
        {start}–{end} of {totalItems} {itemLabel}
      </span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          disabled={!hasPrev}
          aria-label="Previous page"
          {...(hrefForPage && hasPrev
            ? { render: <Link href={hrefForPage(page - 1)} />, nativeButton: false }
            : { onClick: () => onPageChange?.(page - 1) })}
        >
          <ChevronLeft />
        </Button>
        <span className="min-w-[3rem] text-center font-medium text-foreground">
          {page} / {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          disabled={!hasNext}
          aria-label="Next page"
          {...(hrefForPage && hasNext
            ? { render: <Link href={hrefForPage(page + 1)} />, nativeButton: false }
            : { onClick: () => onPageChange?.(page + 1) })}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
