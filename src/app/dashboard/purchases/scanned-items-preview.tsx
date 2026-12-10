"use client";

import { AlertTriangle, CheckCircle2, Package } from "lucide-react";
import { useTranslations } from "next-intl";
import { computeScanTotals, convertPackLineToUnits, type AnalyzedBill } from "@/lib/purchase-bill-scan";
import { cn, formatCurrency } from "@/lib/utils";

/** YYYY-MM-DD → MM/YY, the way expiry is printed on Indian bills and strips. */
function shortExpiry(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-\d{2}$/);
  return m ? `${m[2]}/${m[1].slice(2)}` : ymd;
}

/**
 * Read-only list of what was read from the bill, shown before "Apply" so the owner can hold the paper next to
 * the screen and tick it off line by line, with a total that says whether it adds up to the printed bill.
 */
export function ScannedItemsPreview({
  analysis,
  billTotal,
  otcBatch,
  otcExpiry,
  packMode,
  onPackChoice,
}: {
  analysis: AnalyzedBill;
  billTotal: number | null | undefined;
  /** Filled in when the owner pressed "Fill OTC defaults"; shown greyed in place of a blank batch / expiry. */
  otcBatch: string | null;
  otcExpiry: string | null;
  /** Per line: bill counts outer packs ("convert") or pieces ("asBilled"). Missing on an "ask" line = not answered. */
  packMode: Record<number, "convert" | "asBilled">;
  onPackChoice: (index: number, mode: "convert" | "asBilled") => void;
}) {
  const t = useTranslations("Purchases");
  const totals = computeScanTotals(analysis, billTotal);

  const rows = analysis.items.map((item, index) => {
    const amount = item.lineAmount ?? item.computedBaseAmount;
    const gst = item.gstPercent ?? item.snappedGst;
    const batch = item.normalizedBatch || otcBatch;
    const expiry = item.normalizedExpiry || otcExpiry;
    const d = item.pack;
    const pack = d.size > 1
      ? {
          size: d.size,
          packLabel: d.packLabel,
          unit: d.unitLabel,
          mode: packMode[index] ?? null,
          ask: d.mode === "ask",
          why: d.why,
          result: convertPackLineToUnits({ quantity: item.quantity, freeQuantity: item.freeQuantity, rate: item.rate, mrp: item.mrp }, d.size),
        }
      : null;
    return { item, index, amount, gst, batch, expiry, pack, batchIsDefault: !item.normalizedBatch && !!otcBatch, expiryIsDefault: !item.normalizedExpiry && !!otcExpiry };
  });

  const missing = <span className="font-medium text-amber-700 dark:text-amber-300">{t("scan.preview.missing")}</span>;

  const medicineTag = (row: (typeof rows)[number]) =>
    row.item.matchedMedicine ? (
      <span className="flex min-w-0 items-center gap-1 text-[0.6875rem] text-muted-foreground">
        <CheckCircle2 className="h-3 w-3 shrink-0 text-primary" />
        <span className="truncate">{t("scan.preview.matchedAs", { name: row.item.matchedMedicine.name })}</span>
      </span>
    ) : (
      <span className="inline-flex w-fit rounded bg-primary/10 px-1.5 py-0.5 text-[0.625rem] font-semibold text-primary">
        {t("scan.preview.newMedicine")}
      </span>
    );

  // Per strip or per piece decides what one unit of stock costs and sells for: a wrong pick bills a tablet at the
  // strip's MRP. Decided from the store's price history + the Pkg column; when unsure the owner MUST pick here.
  const packControl = (row: (typeof rows)[number]) => {
    const p = row.pack;
    const info = row.item.pack.pack;
    const pkgLine = row.item.packText ? (
      <p className="text-[0.6875rem] text-muted-foreground">
        {t("scan.pack.pkg", { text: row.item.packText })}
        {info?.kind === "offer" ? ` · ${t("scan.pack.offer")}` : ""}
      </p>
    ) : null;
    if (!p) return pkgLine;
    const unanswered = p.ask && !p.mode;
    const option = (mode: "convert" | "asBilled", label: string) => (
      <button
        type="button"
        onClick={() => onPackChoice(row.index, mode)}
        aria-pressed={p.mode === mode}
        className={cn(
          "min-h-9 rounded-md border px-2 py-1 text-left text-[0.6875rem] font-medium transition-colors",
          p.mode === mode
            ? "border-primary bg-primary/10 text-primary"
            : "border-border bg-background text-foreground hover:bg-muted",
        )}
      >
        {p.mode === mode ? <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 align-[-2px]" /> : null}
        {label}
      </button>
    );
    return (
      <div className={cn("mt-1 space-y-1 rounded-md", unanswered && "border border-amber-400 bg-amber-50 p-1.5 dark:border-amber-400/40 dark:bg-amber-400/10")}>
        {pkgLine}
        {unanswered ? (
          <p className="flex items-start gap-1 text-[0.6875rem] font-semibold text-amber-800 dark:text-amber-200">
            <Package className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t("scan.pack.choose", { pack: p.packLabel, unit: p.unit })} {t(`scan.pack.why.${p.why}` as Parameters<typeof t>[0])}
          </p>
        ) : null}
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {option("convert", t("scan.pack.perPack", { qty: row.item.quantity, pack: p.packLabel, size: p.size, total: p.result.quantity, unit: p.unit, rate: formatCurrency(p.result.unitCost) }))}
          {/* as billed: a known medicine keeps its own piece; a new one is then counted in whole strips */}
          {option("asBilled", t("scan.pack.perPiece", { qty: row.item.quantity, unit: row.item.matchedMedicine ? p.unit : p.packLabel, rate: formatCurrency(row.item.rate) }))}
        </div>
      </div>
    );
  };

  const qtyText = (row: (typeof rows)[number]) =>
    row.item.freeQuantity > 0
      ? t("scan.preview.qtyWithFree", { qty: row.item.quantity, free: row.item.freeQuantity })
      : String(row.item.quantity);

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold">{t("scan.preview.title", { count: rows.length })}</p>

      <div className="max-h-[60vh] overflow-auto rounded-lg border border-border">
        {/* Phone: one card per line, the amount on the right like on the paper */}
        <ul className="divide-y divide-border sm:hidden">
          {rows.map((row) => (
            <li key={row.index} className={cn("space-y-1 px-3 py-2.5 text-xs", row.item.mathMismatch && "bg-amber-50 dark:bg-amber-400/10")}>
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-medium leading-snug">
                  <span className="text-muted-foreground">{row.index + 1}. </span>
                  {row.item.rawName}
                </p>
                <p className="shrink-0 font-semibold tabular-nums">{formatCurrency(row.amount)}</p>
              </div>
              {medicineTag(row)}
              {packControl(row)}
              <p className="text-muted-foreground tabular-nums">
                {t("scan.preview.qtyRate", { qty: qtyText(row), rate: formatCurrency(row.item.rate) })}
                {row.item.discountPercent > 0 ? ` · ${t("scan.preview.disc", { pct: row.item.discountPercent })}` : ""}
                {` · GST ${row.gst}%`}
                {row.item.mrp != null ? ` · MRP ${formatCurrency(row.item.mrp)}` : ""}
              </p>
              <p className="text-muted-foreground">
                {t("scan.preview.batch")}:{" "}
                {row.batch ? <span className={cn("font-mono text-foreground", row.batchIsDefault && "text-muted-foreground italic")}>{row.batch}</span> : missing}
                {" · "}
                {t("scan.preview.expiry")}:{" "}
                {row.expiry ? <span className={cn("text-foreground", row.expiryIsDefault && "text-muted-foreground italic")}>{shortExpiry(row.expiry)}</span> : missing}
              </p>
              {row.item.mathMismatch ? (
                <p className="flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  {t("scan.preview.lineCheck", { computed: formatCurrency(row.item.computedBaseAmount) })}
                </p>
              ) : null}
            </li>
          ))}
        </ul>

        {/* Tablet / desktop: the same columns as the paper bill */}
        <table className="hidden w-full text-xs sm:table">
          <thead className="sticky top-0 bg-muted text-[0.6875rem] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">#</th>
              <th className="px-2 py-1.5 text-left font-medium">{t("scan.preview.colItem")}</th>
              <th className="px-2 py-1.5 text-left font-medium">{t("scan.preview.batch")}</th>
              <th className="px-2 py-1.5 text-left font-medium">{t("scan.preview.expiry")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{t("scan.preview.colQty")}</th>
              <th className="px-2 py-1.5 text-right font-medium">MRP</th>
              <th className="px-2 py-1.5 text-right font-medium">{t("scan.preview.colRate")}</th>
              <th className="px-2 py-1.5 text-right font-medium">GST</th>
              <th className="px-2 py-1.5 text-right font-medium">{t("scan.preview.colAmount")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.index} className={cn("align-top", row.item.mathMismatch && "bg-amber-50 dark:bg-amber-400/10")}>
                <td className="px-2 py-1.5 text-muted-foreground">{row.index + 1}</td>
                <td className="max-w-[18rem] px-2 py-1.5">
                  <p className="font-medium leading-snug">{row.item.rawName}</p>
                  <div className="mt-0.5">{medicineTag(row)}</div>
                  {packControl(row)}
                  {row.item.mathMismatch ? (
                    <p className="mt-0.5 flex items-center gap-1 font-medium text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      {t("scan.preview.lineCheck", { computed: formatCurrency(row.item.computedBaseAmount) })}
                    </p>
                  ) : null}
                </td>
                <td className="px-2 py-1.5">
                  {row.batch ? <span className={cn("font-mono", row.batchIsDefault && "text-muted-foreground italic")}>{row.batch}</span> : missing}
                </td>
                <td className="px-2 py-1.5">
                  {row.expiry ? <span className={cn(row.expiryIsDefault && "text-muted-foreground italic")}>{shortExpiry(row.expiry)}</span> : missing}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{qtyText(row)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{row.item.mrp != null ? formatCurrency(row.item.mrp) : "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {formatCurrency(row.item.rate)}
                  {row.item.discountPercent > 0 ? (
                    <span className="block text-[0.625rem] text-muted-foreground">{t("scan.preview.disc", { pct: row.item.discountPercent })}</span>
                  ) : null}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">{row.gst}%</td>
                <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{formatCurrency(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals: the one number the owner checks against the paper */}
      <div className="ml-auto w-full space-y-1 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs sm:max-w-sm">
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">{t("scan.preview.goodsValue")}</span>
          <span className="tabular-nums">{formatCurrency(totals.itemsTotal)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">
            {analysis.isGstInclusive ? t("scan.preview.gstIncluded") : t("scan.preview.gstAdded")}
          </span>
          <span className="tabular-nums">{formatCurrency(totals.gstTotal)}</span>
        </div>
        <div className="flex justify-between gap-3 border-t border-border pt-1 text-sm font-semibold">
          <span>{t("scan.preview.ourTotal")}</span>
          <span className="tabular-nums">{formatCurrency(totals.ourTotal)}</span>
        </div>
        {totals.billTotal != null ? (
          <>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{t("scan.preview.printedTotal")}</span>
              <span className="tabular-nums">{formatCurrency(totals.billTotal)}</span>
            </div>
            {totals.matchesBill ? (
              <p className="flex items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 font-medium text-primary">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {totals.difference ? t("scan.preview.matchesRoundOff", { diff: formatCurrency(Math.abs(totals.difference)) }) : t("scan.preview.matches")}
              </p>
            ) : (
              <p className="flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t("scan.preview.differs", { diff: formatCurrency(Math.abs(totals.difference ?? 0)) })}
              </p>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
