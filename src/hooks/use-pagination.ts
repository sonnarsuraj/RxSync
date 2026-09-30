"use client";

import { useMemo, useState } from "react";

/**
 * Client-side pagination over an already-fetched array. Pass a `resetKey`
 * (e.g. a search/filter signature) so changing filters jumps back to page 1
 * instead of leaving the user stranded on a now out-of-range page.
 */
export function usePagination<T>(items: T[], pageSize: number, resetKey?: unknown) {
  const [page, setPage] = useState(1);
  const [prevResetKey, setPrevResetKey] = useState(resetKey);

  if (resetKey !== undefined && prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    if (page !== 1) setPage(1);
  }

  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const pageItems = useMemo(
    () => items.slice((safePage - 1) * pageSize, safePage * pageSize),
    [items, safePage, pageSize],
  );

  return { page: safePage, setPage, totalPages, totalItems, pageItems, pageSize };
}
