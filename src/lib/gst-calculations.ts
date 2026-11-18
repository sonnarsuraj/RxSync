// Reverse-GST math flips on this date (see brain.md's standing conventions):
// pre-cutover sales stored unit_price EXCLUSIVE of GST (tax added on top);
// post-cutover sales store it INCLUSIVE (tax backed out of unit_price).
//
// Single source of truth for this — it used to live only inside
// lib/actions/reports.ts, but that file is "use server" (every export must
// be async, so this sync helper couldn't be exported for reports/page.tsx
// and gross-profit/page.tsx to import), forcing both pages to carry their
// own copy-pasted version instead. That duplication is exactly what let a
// real free-quantity COGS bug ship to one file while the other was already
// correct (see brain.md's 2026-08-05 fix log) — moved here so none of the
// three call sites (this file's own consumer in reports.ts, plus the two
// page components) can drift out of sync with create_sale's real math again.
export const PRICING_FORMULA_CUTOVER = new Date("2026-07-16T00:00:00Z");

/**
 * True for a sale made before the reverse-GST `create_sale` (unit_price stored EXCLUSIVE of GST). The single TS home
 * of the era rule; the SQL mirror is `private.is_old_pricing_era()` / `private.pricing_era_cutover()` (migration
 * 20261118120000_pricing_era_helper.sql, used by create_sale_return, edit_sale and daily_summary_data). Keep both in
 * step: the cutover is 2026-07-16 00:00 UTC on both sides.
 */
export function isOldPricingEra(saleDate: string | Date): boolean {
  return new Date(saleDate) < PRICING_FORMULA_CUTOVER;
}

export type GstLineItem = {
  quantity: number;
  unit_price: number;
  discount_percent: number | null;
  gst_percent: number | null;
};

export function computeLineGst(item: GstLineItem, saleDate: string) {
  const gstRate = item.gst_percent || 0;
  const qty = item.quantity;
  const price = item.unit_price;
  const disc = item.discount_percent || 0;
  const isOldEra = new Date(saleDate) < PRICING_FORMULA_CUTOVER;

  let lineInclusive: number;
  let lineTaxable: number;
  if (isOldEra) {
    lineTaxable = qty * price * (1 - disc / 100);
    lineInclusive = lineTaxable * (1 + gstRate / 100);
  } else {
    lineInclusive = qty * price * (1 - disc / 100);
    lineTaxable = lineInclusive / (1 + gstRate / 100);
  }
  return { lineInclusive, lineTaxable, lineGst: lineInclusive - lineTaxable };
}
