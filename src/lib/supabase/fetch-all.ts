// Supabase/PostgREST returns at most `max_rows` (1000, see supabase/config.toml) rows per request, silently.
// A store with more customers than that (easy after importing an old register) would otherwise see a truncated
// list, wrong totals and missing names in the billing picker. This reads a query page by page until it runs dry.
//
//   const { data } = await fetchAllRows((from, to) =>
//     supabase.from("customers").select("id, name").order("name").order("id").range(from, to));
//
// The query must have a TOTAL order (add .order("id") last), otherwise rows can repeat or go missing across pages.

type Page<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
  { pageSize = 1000, maxRows = 100_000 }: { pageSize?: number; maxRows?: number } = {},
): Promise<{ data: T[]; error: string | null }> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) return { data: rows, error: error.message };
    const got = data ?? [];
    rows.push(...got);
    if (got.length < pageSize) break;
  }
  return { data: rows, error: null };
}
