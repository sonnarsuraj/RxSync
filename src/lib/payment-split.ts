// How one bill was actually paid: cash, UPI, card, or left on udhaar. Pure, so every screen that adds up
// collections (Daily Collection, the dashboard counter, reports) applies the same rule.

export type PaidSale = {
  total: number | string;
  amount_paid: number | string;
  payment_mode: string;
  /** The cash part of a split UPI payment (NULL for every other bill). */
  cash_portion?: number | string | null;
};

export type Collected = {
  cash: number;
  upi: number;
  card: number;
  /** Billed but not paid at the counter: it went on the customer's udhaar. */
  credit: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * collected = what was paid, capped at the bill (a stray amount_paid above the total is never money received).
 * UPI and card are what they say; anything else (cash, or the part paid up front on a credit bill) is cash.
 * A split bill is a UPI bill whose `cash_portion` was taken in cash: that part moves from UPI to cash.
 */
export function collectedByMode(sale: PaidSale): Collected {
  const total = Number(sale.total);
  const collected = Math.min(Math.max(Number(sale.amount_paid), 0), total);
  const out: Collected = { cash: 0, upi: 0, card: 0, credit: round2(total - collected) };
  if (sale.payment_mode === "upi") {
    const cashPart = Math.min(Math.max(Number(sale.cash_portion ?? 0) || 0, 0), collected);
    out.cash = round2(cashPart);
    out.upi = round2(collected - cashPart);
  } else if (sale.payment_mode === "card") {
    out.card = round2(collected);
  } else {
    out.cash = round2(collected);
  }
  return out;
}

/** True when the bill was paid partly in cash and partly by UPI. */
export function isSplitPayment(sale: Pick<PaidSale, "payment_mode" | "cash_portion">): boolean {
  return sale.payment_mode === "upi" && Number(sale.cash_portion ?? 0) > 0;
}

/**
 * How a bill's payment reads in a list or export: "cash", "upi", "card", "credit", or "cash + upi" for a split.
 * (The stored payment_mode stays "upi" for a split; this is only the label.)
 */
export function paymentModeLabel(sale: Pick<PaidSale, "payment_mode" | "cash_portion">): string {
  return isSplitPayment(sale) ? "cash + upi" : sale.payment_mode;
}

/**
 * Splits a bill amount between cash and UPI for a "bills by mode" total (reports): a split bill's cash share comes
 * out of its UPI bucket. `amount` is whatever is being added up for that bill (its total, or what was collected).
 */
export function splitBucket(sale: Pick<PaidSale, "payment_mode" | "cash_portion">, amount: number): { cash: number; upi: number } | null {
  if (!isSplitPayment(sale)) return null;
  const cash = Math.min(Math.max(Number(sale.cash_portion), 0), amount);
  return { cash: round2(cash), upi: round2(amount - cash) };
}
