// Margin analysis: revenue, cost and margin % per group (category, company, supplier). Pure.
export type MarginLine = { group: string; taxable: number; cost: number; costKnown: boolean };

export type MarginRow = {
  group: string;
  revenue: number;
  cost: number;
  profit: number;
  /** margin over the revenue whose cost is known; null when no line in the group has a recorded cost */
  marginPct: number | null;
  lines: number;
  /** share of the group's revenue whose cost is unknown (0-1) */
  unknownShare: number;
  low: boolean;
};

export const LOW_MARGIN_PCT = 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function groupMargins(lines: MarginLine[], lowThreshold = LOW_MARGIN_PCT): MarginRow[] {
  const acc = new Map<string, { rev: number; cost: number; costedRev: number; unknownRev: number; lines: number }>();
  for (const l of lines) {
    const a = acc.get(l.group) ?? { rev: 0, cost: 0, costedRev: 0, unknownRev: 0, lines: 0 };
    a.rev += l.taxable;
    a.lines += 1;
    if (l.costKnown) {
      a.cost += l.cost;
      a.costedRev += l.taxable;
    } else {
      a.unknownRev += l.taxable;
    }
    acc.set(l.group, a);
  }
  return [...acc.entries()]
    .map(([group, a]) => {
      const marginPct = a.costedRev > 0 ? Math.round(((a.costedRev - a.cost) / a.costedRev) * 1000) / 10 : null;
      return {
        group,
        revenue: r2(a.rev),
        cost: r2(a.cost),
        profit: r2(a.costedRev - a.cost),
        marginPct,
        lines: a.lines,
        unknownShare: a.rev > 0 ? Math.round((a.unknownRev / a.rev) * 1000) / 1000 : 0,
        low: marginPct !== null && marginPct < lowThreshold,
      };
    })
    .sort((x, y) => y.revenue - x.revenue || x.group.localeCompare(y.group));
}

export function totalMargin(rows: MarginRow[]): { revenue: number; cost: number; profit: number; marginPct: number | null } {
  const revenue = rows.reduce((s, r) => s + r.revenue, 0);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const profit = rows.reduce((s, r) => s + r.profit, 0);
  const costedRev = cost + profit;
  return { revenue: r2(revenue), cost: r2(cost), profit: r2(profit), marginPct: costedRev > 0 ? Math.round((profit / costedRev) * 1000) / 10 : null };
}
