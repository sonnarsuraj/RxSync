// Customer statement for WhatsApp: the last N balance-moving lines (date, type, amount). The surrounding sentence
// (store name, balance, greeting) is a translated next-intl message built by the caller; this only formats the lines.

export type StatementKind = "bill" | "payment" | "adjustment";
export type StatementEntry = { timestamp: string; kind: StatementKind; amount: number };
export type StatementLabels = Record<StatementKind, string>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "22 Oct 2026" in Indian time. */
export function statementDate(iso: string): string {
  const d = new Date(Date.parse(iso) + 5.5 * 3600_000);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Plain rupee text: "Rs 1,250.50" (WhatsApp-safe; no special glyphs). */
export function statementAmount(n: number): string {
  const abs = Math.abs(Math.round(n * 100) / 100);
  const s = abs.toLocaleString("en-IN", { minimumFractionDigits: abs % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  return `Rs ${s}`;
}

/** Entries in any order -> the latest `limit`, oldest first, one text line each. + = they owe more, - = less. */
export function buildStatementLines(entries: StatementEntry[], labels: StatementLabels, limit = 10): string[] {
  return [...entries]
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, limit)
    .reverse()
    .map((e) => `${statementDate(e.timestamp)} | ${labels[e.kind]} | ${e.amount < 0 ? "-" : "+"}${statementAmount(e.amount)}`);
}
