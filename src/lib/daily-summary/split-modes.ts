// The daily_summary_data RPC groups bills by their stored payment_mode, so a cash+UPI split bill (mode stays 'upi')
// lands entirely under UPI. Every other collections view moves the cash share into the cash bucket (lib/payment-split.ts);
// this applies the same rule to the email's "payments" table so the owner sees one cash figure everywhere.

import { splitBucket, type PaidSale } from "@/lib/payment-split";

export type ModeRow = { mode: string; count: number; total: number };
export type SplitBill = Pick<PaidSale, "payment_mode" | "cash_portion"> & { total: number | string };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Returns a new modes list with each split bill's cash share moved from the UPI row to the cash row. */
export function applySplitToModes(modes: ModeRow[], splitBills: SplitBill[]): ModeRow[] {
  const out = modes.map((m) => ({ ...m }));
  const row = (mode: string) => {
    let r = out.find((m) => m.mode === mode);
    if (!r) {
      r = { mode, count: 0, total: 0 };
      out.push(r);
    }
    return r;
  };
  for (const bill of splitBills) {
    const parts = splitBucket(bill, Number(bill.total));
    if (!parts || parts.cash <= 0) continue;
    const upi = row("upi");
    const cash = row("cash");
    upi.total = round2(upi.total - parts.cash);
    cash.total = round2(cash.total + parts.cash);
    cash.count += 1; // the bill was paid partly in cash, so it counts there too
    if (parts.upi <= 0) upi.count = Math.max(0, upi.count - 1); // fully cash after all: no longer a UPI bill
  }
  return out.filter((m) => m.count > 0 || m.total > 0).sort((a, b) => b.total - a.total);
}
