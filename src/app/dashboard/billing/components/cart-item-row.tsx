"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, Minus, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn, formatCurrency } from "@/lib/utils";
import { computeBelowCostLine, type LastCustomerRate } from "@/lib/billing-cost";
import { CartNumberInput } from "./cart-number-input";
import { daysUntil, expiryState, packBreakdown } from "./billing-helpers";
import type { CartItem } from "./billing-types";

type UnitMode = "strip" | "loose";

/**
 * One line of the bill. Quantities are always in base units (tablets); the Full strip / Loose switch only changes
 * how far the + / − buttons and the quick-add chip move, so the billed quantity and price maths are untouched.
 */
export function CartItemRow({
  item,
  todayYmd,
  onQuantity,
  onFree,
  onDiscount,
  onRate,
  canViewCost = false,
  lastRate = null,
  oddQuantity = null,
  onConfirmQuantity,
  onRemove,
  onChangeBatch,
}: {
  item: CartItem;
  /** YYYY-MM-DD, for the near-expiry warning. */
  todayYmd: string;
  onQuantity: (next: number) => void;
  onFree: (next: number) => void;
  onDiscount: (next: number) => void;
  /** Change this line's rate for this bill (capped at the batch MRP by the cart). Omitted = rate not editable. */
  onRate?: (next: number) => void;
  canViewCost?: boolean;
  lastRate?: LastCustomerRate | null;
  /** Far more than this store usually sells at once: asks "is this right?" until confirmed. */
  oddQuantity?: { usualMax: number } | null;
  onConfirmQuantity?: () => void;
  onRemove: () => void;
  onChangeBatch: () => void;
}) {
  const t = useTranslations("BillingPos");
  const tb = useTranslations("Billing");
  const pack = item.secondaryPackSize && item.secondaryPackSize > 1 ? item.secondaryPackSize : 0;
  const packWord = item.secondaryUnitLabel || t("strip");
  const [mode, setMode] = useState<UnitMode>(pack && item.quantity > 0 && item.quantity % pack === 0 ? "strip" : "loose");
  const step = pack && mode === "strip" ? pack : 1;
  const quickAdd = pack && mode === "strip" ? pack : 5;

  const days = daysUntil(item.expiryDate, todayYmd);
  const state = expiryState(days);
  const lineTotal = item.quantity * item.unitPrice * (1 - item.discountPercent / 100);
  const rateChanged = item.listPrice !== undefined && Math.abs(item.unitPrice - item.listPrice) >= 0.005;
  const belowCost = canViewCost
    ? computeBelowCostLine({
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
        gstPercent: item.gstPercent,
        quantity: item.quantity,
        purchasePrice: item.purchasePrice,
        costIncludesGst: item.costIncludesGst,
      })
    : { isBelowCost: false, lossPerUnit: 0, totalLoss: 0 };
  const lastDateLabel = lastRate
    ? new Date(lastRate.saleDate).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" })
    : null;

  // A rate can never go above the batch MRP, so never offer an old price that would not be accepted.
  const lastRateOffer = lastRate ? (item.mrp > 0 ? Math.min(lastRate.unitPrice, item.mrp) : lastRate.unitPrice) : 0;

  return (
    <div id={`cart-line-${item.batchId}`} className={cn("rounded-2xl border bg-card p-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]", state === "expired" ? "border-destructive/50" : "border-border")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-sm font-medium leading-tight">{item.medicineName}</p>
            {item.rackLocation ? (
              <span className="rounded bg-primary/10 px-1.5 py-px text-[0.625rem] font-medium text-primary">{t("rackLabel", { rack: item.rackLocation })}</span>
            ) : null}
            {item.prescriptionRequired ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 dark:bg-amber-400/15 px-1.5 py-px text-[0.625rem] font-semibold text-warning">
                <AlertTriangle className="h-2.5 w-2.5" strokeWidth={2} />
                {t("rxBadge")}
              </span>
            ) : null}
            {belowCost.isBelowCost ? (
              <span className="inline-flex items-center gap-0.5 rounded bg-destructive/10 px-1.5 py-px text-[0.625rem] font-semibold text-destructive tabular-nums">
                <AlertTriangle className="h-2.5 w-2.5" strokeWidth={2} />
                {t("belowCostChip", { amount: formatCurrency(belowCost.lossPerUnit) })}
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              onClick={onChangeBatch}
              aria-label={t("changeBatchFor", { name: item.medicineName })}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground transition-colors hover:bg-muted"
            >
              {item.batchNo ? t("batchLabelNo", { no: item.batchNo }) : t("batchLabel", { date: item.expiryDate })}
              <ChevronDown className="h-3 w-3" strokeWidth={1.75} />
            </button>
            {item.batchNo ? <span className="font-mono text-[0.6875rem] text-muted-foreground">{item.expiryDate}</span> : null}
            {state === "expired" ? (
              <span className="text-[0.6875rem] font-semibold text-destructive">{t("expiredShort")}</span>
            ) : state === "urgent" || state === "soon" ? (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-[0.6875rem] font-medium tabular-nums",
                  state === "urgent" ? "text-destructive" : "text-warning",
                )}
              >
                <AlertTriangle className="h-3 w-3" strokeWidth={1.75} />
                {t("nearExpiry", { days })}
              </span>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${tb("remove")} ${item.medicineName}`}
          className="flex h-8 w-8 shrink-0 pointer-coarse:size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      {pack ? (
        <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-0.5" role="group" aria-label={t("unitModeLabel")}>
          {(["strip", "loose"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-[10px] px-2 py-1.5 text-xs font-medium transition-colors",
                mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m === "strip" ? t("modeStrip", { pack: packWord, size: pack, unit: item.unitLabel }) : t("modeLoose", { unit: item.unitLabel })}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-2.5 flex items-center gap-2">
        <div className="flex items-center rounded-xl border border-border bg-background">
          <button
            type="button"
            aria-label={t("decrease")}
            disabled={item.quantity - step < 1}
            onClick={() => onQuantity(item.quantity - step)}
            className="flex h-10 w-10 items-center justify-center rounded-l-xl pointer-coarse:size-12 text-foreground transition-colors hover:bg-muted active:scale-95 disabled:opacity-40"
          >
            <Minus className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <CartNumberInput
            min="1"
            max={item.availableQty}
            step="1"
            inputMode="numeric"
            value={item.quantity}
            aria-label={`Quantity for ${item.medicineName}`}
            onCommit={onQuantity}
            className="h-10 w-14 rounded-none pointer-coarse:h-12 border-x border-y-0 border-border px-1 text-center text-sm font-semibold tabular-nums shadow-none focus-visible:ring-0"
          />
          <button
            type="button"
            aria-label={t("increase")}
            disabled={item.quantity + step > item.availableQty}
            onClick={() => onQuantity(item.quantity + step)}
            className="flex h-10 w-10 items-center justify-center rounded-r-xl pointer-coarse:size-12 text-foreground transition-colors hover:bg-muted active:scale-95 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <button
          type="button"
          disabled={item.quantity + quickAdd > item.availableQty}
          onClick={() => onQuantity(item.quantity + quickAdd)}
          className="rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10 active:scale-95 disabled:opacity-40"
        >
          {pack && mode === "strip" ? t("addPack", { pack: packWord }) : t("addLoose", { count: quickAdd })}
        </button>
        <p className="ml-auto text-right text-base font-semibold tabular-nums">{formatCurrency(lineTotal)}</p>
      </div>

      {oddQuantity ? (
        <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-200">
          <span>{t("oddQty", { qty: item.quantity, max: oddQuantity.usualMax })}</span>
          <button type="button" onClick={onConfirmQuantity} className="rounded-md border border-amber-400 bg-card px-2.5 py-1 font-semibold text-foreground">
            {t("oddQtyYes")}
          </button>
        </div>
      ) : null}

      <p className="mt-1.5 text-[0.6875rem] text-muted-foreground tabular-nums">
        {t("perUnit", { price: formatCurrency(item.unitPrice), unit: item.unitLabel })}
        {pack ? ` · ${t("perPack", { price: formatCurrency(item.unitPrice * pack), pack: packWord })}` : ""}
        {pack ? ` · ${packBreakdown(item.quantity, pack, item.unitLabel, packWord)}` : ""}
      </p>
      {lastRate && lastDateLabel ? (
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.6875rem] text-muted-foreground tabular-nums">
          <span>{t("lastRateHint", { price: formatCurrency(lastRate.unitPrice), date: lastDateLabel })}</span>
          {onRate && Math.abs(lastRateOffer - item.unitPrice) >= 0.01 ? (
            <button
              type="button"
              onClick={() => onRate(lastRateOffer)}
              className="font-medium text-primary hover:underline"
            >
              {t("useLastRate", { price: formatCurrency(lastRateOffer) })}
            </button>
          ) : null}
        </p>
      ) : null}

      <div className={cn("mt-2 grid gap-2", onRate ? "grid-cols-3" : "grid-cols-2")}>
        {onRate ? (
          <div className="flex min-w-0 flex-col gap-1">
            <label className="flex flex-col gap-1 text-[0.625rem] font-medium uppercase tracking-wide text-muted-foreground">
              {t("rate")}
              <CartNumberInput
                min="0.01"
                max={item.mrp > 0 ? item.mrp : undefined}
                step="0.01"
                inputMode="decimal"
                value={item.unitPrice}
                aria-label={`${t("rate")} — ${item.medicineName}`}
                onCommit={onRate}
                className={cn("h-9 text-sm tabular-nums", rateChanged && "border-primary/60 bg-primary/5 font-semibold")}
              />
            </label>
            {rateChanged ? (
              <span className="truncate text-[0.625rem] text-muted-foreground tabular-nums">
                {t("rateWas", { price: formatCurrency(item.listPrice as number) })} ·{" "}
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => onRate(item.listPrice as number)}>
                  {t("rateReset")}
                </button>
              </span>
            ) : item.mrp > 0 ? (
              <span className="truncate text-[0.625rem] text-muted-foreground tabular-nums">{t("rateMax", { mrp: formatCurrency(item.mrp) })}</span>
            ) : null}
          </div>
        ) : null}
        <label className="flex flex-col gap-1 text-[0.625rem] font-medium uppercase tracking-wide text-muted-foreground">
          {t("free")}
          <CartNumberInput
            min="0"
            max={item.availableQty - item.quantity}
            step="1"
            inputMode="numeric"
            value={item.freeQuantity}
            aria-label={`Free quantity — ${item.medicineName}`}
            onCommit={onFree}
            className="h-9 text-sm tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-1 text-[0.625rem] font-medium uppercase tracking-wide text-muted-foreground">
          {t("discPercent")}
          <CartNumberInput
            min="0"
            max="100"
            step="1"
            inputMode="numeric"
            value={item.discountPercent}
            aria-label={`Discount percent — ${item.medicineName}`}
            onCommit={onDiscount}
            className="h-9 text-sm tabular-nums"
          />
        </label>
      </div>
    </div>
  );
}
