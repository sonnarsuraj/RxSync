// Pure helpers for the Ctrl/Cmd+K global search: query clean-up, safe ILIKE patterns, ranking and result links.

export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_CHARS = 60;
export const SEARCH_LIMIT_PER_GROUP = 5;

export type SearchGroup = "medicines" | "customers" | "suppliers" | "bills";

export type SearchResult = {
  group: SearchGroup;
  id: number;
  /** Main line (medicine / customer / supplier name, or the bill number). */
  title: string;
  /** Secondary line (phone, company, customer name...). */
  subtitle?: string;
  href: string;
};

/** Trim, collapse whitespace, drop control characters and cap the length. */
export function normalizeQuery(raw: string): string {
  const cleaned = Array.from(String(raw ?? ""))
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.slice(0, SEARCH_MAX_CHARS).trim();
}

export function isSearchable(raw: string): boolean {
  return normalizeQuery(raw).length >= SEARCH_MIN_CHARS;
}

/** Escapes the ILIKE wildcards so a typed "%" or "_" is matched literally. */
export function escapeIlike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * The ILIKE pattern for a typed query. `%` and `_` are escaped; the characters that would break a PostgREST `or(...)`
 * filter (commas, parentheses, quotes, asterisks) are replaced by spaces first, so the pattern can be dropped into one safely.
 */
export function ilikePattern(raw: string): string {
  const q = normalizeQuery(raw).replace(/[,()"'*]/g, " ").replace(/\s+/g, " ").trim();
  return `%${escapeIlike(q)}%`;
}

/** Digits-only form of the query for phone matching ("98 765-43" -> "9876543"); empty when it has fewer than 3 digits. */
export function phoneDigits(raw: string): string {
  const d = normalizeQuery(raw).replace(/\D/g, "");
  return d.length >= 3 ? d : "";
}

/** 0 = best. Exact > starts with > a word starts with > contains > no match (Infinity). */
export function matchRank(query: string, text: string): number {
  const q = normalizeQuery(query).toLowerCase();
  const s = String(text ?? "").toLowerCase();
  if (!q || !s) return Infinity;
  if (s === q) return 0;
  if (s.startsWith(q)) return 1;
  if (s.split(/[\s\-/.,()]+/).some((w) => w.startsWith(q))) return 2;
  if (s.includes(q)) return 3;
  return Infinity;
}

/** Orders results of one group best-match-first (stable for equal ranks); rows that matched only on the subtitle rank after title matches. */
export function rankResults<T extends { title: string; subtitle?: string }>(query: string, items: T[], limit = SEARCH_LIMIT_PER_GROUP): T[] {
  return items
    .map((item, index) => ({
      item,
      index,
      rank: Math.min(matchRank(query, item.title), matchRank(query, item.subtitle ?? "") + 0.5),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((r) => r.item);
}

export function medicineHref(name: string): string {
  return `/dashboard/inventory?q=${encodeURIComponent(name)}`;
}
export function customerHref(id: number): string {
  return `/dashboard/customers/${id}`;
}
export function supplierHref(id: number): string {
  return `/dashboard/suppliers/${id}`;
}
export function billHref(id: number): string {
  return `/dashboard/sales/${id}/invoice`;
}

/** Fixed group display order, used for arrow-key navigation over one flat list. */
export const GROUP_ORDER: SearchGroup[] = ["medicines", "customers", "suppliers", "bills"];

export function flattenGroups(groups: Partial<Record<SearchGroup, SearchResult[]>>): SearchResult[] {
  return GROUP_ORDER.flatMap((g) => groups[g] ?? []);
}

/** Next highlighted index for ArrowDown / ArrowUp, wrapping around; -1 when the list is empty. */
export function moveIndex(current: number, delta: 1 | -1, length: number): number {
  if (length <= 0) return -1;
  if (current < 0) return delta === 1 ? 0 : length - 1;
  return (current + delta + length) % length;
}
