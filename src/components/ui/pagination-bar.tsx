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
 * already-fetched array, or link-based navigation for server-driven pages
 * that paginate via a `?page=` searchParam (real navigation, no client state).
 *
 * Link mode: a *Server Component* must pass the plain strings `prevHref` /
 * `nextHref` — a function prop (`hrefForPage`) can't cross the server→client
 * boundary and fails the server render ("Functions cannot be passed directly
 * to Client Components"). `hrefForPage` is only usable from client callers.
 */
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  hrefForPage,
  prevHref,
  nextHref,
  itemLabel = "items",
  className,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange?: (page: number) => void;
  hrefForPage?: (page: number) => string;
  prevHref?: string;
  nextHref?: string;
  itemLabel?: string;
  className?: string;
}) {
  if (totalItems <= pageSize) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;
  const prevLink = hasPrev ? (prevHref ?? hrefForPage?.(page - 1)) : undefined;
  const nextLink = hasNext ? (nextHref ?? hrefForPage?.(page + 1)) : undefined;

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
          {...(prevLink
            ? { render: <Link href={prevLink} />, nativeButton: false }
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
          {...(nextLink
            ? { render: <Link href={nextLink} />, nativeButton: false }
            : { onClick: () => onPageChange?.(page + 1) })}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
