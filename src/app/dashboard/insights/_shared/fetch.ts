import "server-only";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Like fetchAllRows, but asks for the row count first and then reads the pages concurrently. The insight pages read
 * a quarter of bill lines (tens of thousands of rows), which one-page-at-a-time makes painfully slow.
 * Falls back to the sequential reader when the count is unavailable. The page query MUST have a total order.
 */
export async function fetchAllParallel<T>(
  count: () => PromiseLike<{ count: number | null; error: { message: string } | null }>,
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  { pageSize = 1000, concurrency = 6, maxRows = 300_000 }: { pageSize?: number; concurrency?: number; maxRows?: number } = {},
): Promise<{ data: T[]; error: string | null }> {
  const { count: total, error: countError } = await count();
  if (countError || total == null) return fetchAllRows(page, { pageSize, maxRows });
  const pages = Math.min(Math.ceil(Math.min(total, maxRows) / pageSize), Math.ceil(maxRows / pageSize));
  const out: T[][] = new Array(pages);
  let error: string | null = null;
  let next = 0;
  async function worker() {
    while (next < pages) {
      const i = next++;
      const { data, error: e } = await page(i * pageSize, i * pageSize + pageSize - 1);
      if (e) { error = e.message; return; }
      out[i] = data ?? [];
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, pages) }, worker));
  return { data: out.flat(), error };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
