"use client";

import { useState } from "react";
import { AlertTriangle, Banknote, BookOpen, CreditCard, GitMerge, QrCode, Smartphone, UserPlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency } from "@/lib/utils";
import { creditStatus, tenderSuggestions } from "./billing-helpers";
import type { Customer, PaymentMode } from "./billing-types";

type Tab = PaymentMode | "split";

const TABS: { tab: Tab; icon: typeof Banknote }[] = [
  { tab: "cash", icon: Banknote },
  { tab: "upi", icon: Smartphone },
  { tab: "split", icon: GitMerge },
  { tab: "card", icon: CreditCard },
  { tab: "credit", icon: BookOpen },
];

const QUICK_DISCOUNTS = [0, 5, 10] as const;

/**
 * Everything between the cart and the Complete Sale button: bill discount, how it is paid (a note-tender helper
 * and change calculator for cash, the QR for UPI, a cash + UPI split, a customer check for udhaar) and the bill
 * maths. Purely presentational: all state and the money rules stay in the billing screen.
 */
export function PaymentModeDeck({
  mode,
  split,
  onModeChange,
  onSplitSelect,
  total,
  subtotal,
  discount,
  roundOff,
  gstTotal,
  balanceDue,
  changeDue,
  cartEmpty,
  tenderText,
  amountPaidTouched,
  onTenderText,
  onTenderAmount,
  onTenderSync,
  roundOffOn,
  onRoundOffChange,
  splitCash,
  onSplitCash,
  splitInvalid,
  hasQr,
  qrAmount,
  onShowQr,
  paymentReference,
  onReferenceChange,
  customer,
  onPickCustomer,
  discountValue,
  onDiscountChange,
  discountError,
}: {
  mode: PaymentMode;
  /** UPI mode with part of the bill taken in cash. */
  split: boolean;
  onModeChange: (mode: PaymentMode) => void;
  onSplitSelect: () => void;
  /** What the customer pays: the bill total, rounded to the rupee for a cash bill with round-off on. */
  total: number;
  /** Sum of the lines, before the bill discount. */
  subtotal: number;
  discount: number;
  /** Added to the bill to make it a whole rupee (0 when none). */
  roundOff: number;
  gstTotal: number;
  balanceDue: number;
  changeDue: number;
  cartEmpty: boolean;
  /** What the cash amount box shows. */
  tenderText: string;
  amountPaidTouched: boolean;
  onTenderText: (value: string) => void;
  onTenderAmount: (value: number) => void;
  onTenderSync: () => void;
  roundOffOn: boolean;
  onRoundOffChange: (on: boolean) => void;
  splitCash: string;
  onSplitCash: (value: string) => void;
  /** The cash part must be more than 0 and less than the bill. */
  splitInvalid: boolean;
  hasQr: boolean;
  qrAmount: number;
  onShowQr: () => void;
  paymentReference: string;
  onReferenceChange: (value: string) => void;
  customer: Customer | null;
  onPickCustomer: () => void;
  discountValue: string;
  onDiscountChange: (value: string) => void;
  discountError: string | null;
}) {
  const t = useTranslations("BillingPos");
  const tb = useTranslations("Billing");
  const [customDiscount, setCustomDiscount] = useState(false);

  const trimmed = discountValue.trim();
  const activeQuick = QUICK_DISCOUNTS.find((p) => (p === 0 ? trimmed === "" || trimmed === "0" : trimmed === `${p}%`));
  const customActive = customDiscount || activeQuick === undefined;

  const activeTab: Tab = split ? "split" : mode;
  const tabLabel = (tab: Tab) =>
    tab === "cash" ? tb("paymentCash") : tab === "upi" ? tb("paymentUpi") : tab === "split" ? t("paySplit") : tab === "card" ? tb("paymentCard") : tb("paymentCredit");

  const tendered = Number(tenderText) || 0;
  const shortBy = mode === "cash" && tendered < total ? Math.round((total - tendered) * 100) / 100 : 0;
  const suggestions = tenderSuggestions(total);

  const splitCashNum = Number(splitCash) || 0;
  const splitUpi = Math.max(0, Math.round((total - splitCashNum) * 100) / 100);

  const credit = customer ? creditStatus(Number(customer.credit_balance ?? 0), customer.credit_limit ?? null, total) : null;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{t("discountLabel")}</span>
          <div className="flex items-center gap-1" role="group" aria-label={t("discountLabel")}>
            {QUICK_DISCOUNTS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={!customActive && activeQuick === p}
                onClick={() => {
                  setCustomDiscount(false);
                  onDiscountChange(p === 0 ? "0" : `${p}%`);
                }}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors",
                  !customActive && activeQuick === p ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
                )}
              >
                {p}%
              </button>
            ))}
            <button
              type="button"
              aria-pressed={customActive}
              onClick={() => setCustomDiscount(true)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                customActive ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              {t("discountCustom")}
            </button>
          </div>
        </div>
        {customActive ? (
          <Input
            id="discountAmount"
            type="text"
            inputMode="decimal"
            placeholder={t("discountPlaceholder")}
            autoComplete="off"
            value={discountValue}
            onChange={(e) => onDiscountChange(e.target.value)}
            className="h-10"
          />
        ) : null}
        {discountError ? <p className="text-xs text-destructive">{discountError}</p> : null}
      </div>

      <div className="grid grid-cols-5 gap-1" role="group" aria-label={tb("paymentMode")}>
        {TABS.map(({ tab, icon: Icon }) => (
          <button
            key={tab}
            type="button"
            aria-pressed={activeTab === tab}
            onClick={() => (tab === "split" ? onSplitSelect() : onModeChange(tab))}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl border px-0.5 py-2 text-[0.6875rem] font-medium leading-tight transition-colors active:scale-95",
              activeTab === tab ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
            <span className="max-w-full truncate">{tabLabel(tab)}</span>
          </button>
        ))}
      </div>

      {activeTab === "cash" ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="amountPaid" className="text-xs font-medium text-muted-foreground">
              {t("cashReceived")}
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">₹</span>
              <Input
                id="amountPaid"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={tenderText}
                onChange={(e) => onTenderText(e.target.value)}
                className="h-10 w-28 text-right text-base font-semibold tabular-nums"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={cartEmpty}
              onClick={onTenderSync}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors active:scale-95 disabled:opacity-40",
                !amountPaidTouched ? "border-primary bg-primary/10 text-primary" : "border-border bg-card hover:bg-muted",
              )}
            >
              {t("exact", { amount: formatCurrency(total) })}
            </button>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={cartEmpty}
                onClick={() => onTenderAmount(s)}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium tabular-nums transition-colors hover:bg-muted active:scale-95 disabled:opacity-40"
              >
                ₹{s}
              </button>
            ))}
          </div>
          {changeDue > 0 ? (
            <div className="flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2.5 text-primary">
              <span className="text-sm font-medium">{t("changeReturn")}</span>
              <span className="text-xl font-semibold tabular-nums">{formatCurrency(changeDue)}</span>
            </div>
          ) : shortBy > 0 && !cartEmpty ? (
            <div className="flex items-center justify-between rounded-xl bg-destructive/10 px-3 py-2 text-destructive">
              <span className="text-sm font-medium">{t("shortBy")}</span>
              <span className="text-base font-semibold tabular-nums">{formatCurrency(shortBy)}</span>
            </div>
          ) : null}
          <label className="flex items-center justify-between gap-3 border-t border-border pt-2.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={roundOffOn}
                onChange={(e) => onRoundOffChange(e.target.checked)}
                className="size-4 shrink-0 accent-[var(--primary)]"
              />
              {t("roundOffToggle")}
            </span>
            {roundOffOn && roundOff !== 0 ? (
              <span className="font-medium tabular-nums text-foreground">
                {roundOff > 0 ? "+" : "−"}
                {formatCurrency(Math.abs(roundOff))}
              </span>
            ) : null}
          </label>
        </div>
      ) : null}

      {activeTab === "upi" || activeTab === "card" ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-border bg-background p-3">
          {activeTab === "upi" && !hasQr ? (
            <p className="text-xs text-muted-foreground">
              {tb("qrMissingHint")}{" "}
              <Link href="/dashboard/settings?tab=payments" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-2">
                {tb("qrMissingLink")}
              </Link>
            </p>
          ) : null}
          {activeTab === "upi" && hasQr ? (
            <Button type="button" variant="outline" disabled={cartEmpty} onClick={onShowQr} className="h-11 gap-2 rounded-xl border-primary/40 font-medium text-primary">
              <QrCode className="h-4 w-4" strokeWidth={1.75} />
              {tb("showQrToCustomer", { amount: formatCurrency(qrAmount) })}
            </Button>
          ) : null}
          <Input
            value={paymentReference}
            onChange={(e) => onReferenceChange(e.target.value.slice(0, 40))}
            placeholder={activeTab === "upi" ? tb("upiRefPlaceholder") : tb("cardRefPlaceholder")}
            autoComplete="off"
            className="h-10 text-sm"
          />
        </div>
      ) : null}

      {activeTab === "split" ? (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-3">
          <p className="text-xs text-muted-foreground">{t("splitHint")}</p>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="splitCash" className="flex items-center gap-1.5 text-sm font-medium">
              <Banknote className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
              {t("splitCashPortion")}
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">₹</span>
              <Input
                id="splitCash"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={splitCash}
                onChange={(e) => onSplitCash(e.target.value)}
                placeholder="0"
                className="h-10 w-28 text-right text-base font-semibold tabular-nums"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Smartphone className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
              {t("splitUpiPortion")}
            </span>
            <span className="text-base font-semibold tabular-nums">{formatCurrency(splitUpi)}</span>
          </div>
          {splitInvalid && splitCash !== "" ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-destructive">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              {t("splitInvalid")}
            </p>
          ) : null}
          {hasQr ? (
            <Button
              type="button"
              variant="outline"
              disabled={cartEmpty || splitInvalid}
              onClick={onShowQr}
              className="h-11 gap-2 rounded-xl border-primary/40 font-medium text-primary"
            >
              <QrCode className="h-4 w-4" strokeWidth={1.75} />
              {tb("showQrToCustomer", { amount: formatCurrency(qrAmount) })}
            </Button>
          ) : null}
          <Input
            value={paymentReference}
            onChange={(e) => onReferenceChange(e.target.value.slice(0, 40))}
            placeholder={tb("upiRefPlaceholder")}
            autoComplete="off"
            className="h-10 text-sm"
          />
        </div>
      ) : null}

      {activeTab === "credit" ? (
        customer ? (
          <div className="flex flex-col gap-1.5 rounded-2xl border border-border bg-background p-3 text-sm">
            <p className="font-medium">{t("udhaarCustomer", { name: customer.name })}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("udhaarExisting", { amount: formatCurrency(Number(customer.credit_balance ?? 0)) })}
              {" · "}
              {credit?.hasLimit ? t("udhaarLimit", { amount: formatCurrency(Number(customer.credit_limit)) }) : t("udhaarNoLimit")}
            </p>
            {credit?.overLimit ? (
              <p className="flex items-center gap-1.5 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                {t("udhaarOverLimit", { after: formatCurrency(credit.after) })}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2 rounded-2xl border border-amber-200 dark:border-amber-400/30 bg-amber-100 dark:bg-amber-400/15 p-3">
            <p className="flex items-start gap-1.5 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>{t("udhaarWalkIn")}</span>
            </p>
            <Button type="button" variant="outline" size="sm" onClick={onPickCustomer} className="gap-1.5 bg-card">
              <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t("udhaarPick")}
            </Button>
          </div>
        )
      ) : null}

      <div className="flex flex-col gap-1.5 rounded-2xl bg-muted/50 p-3.5 text-sm">
        {discount > 0 || roundOff !== 0 ? (
          <div className="flex justify-between">
            <span className="text-muted-foreground">{tb("subtotal")}</span>
            <span className="tabular-nums">{formatCurrency(subtotal)}</span>
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="flex justify-between text-destructive">
            <span>{tb("discount")}</span>
            <span className="tabular-nums">-{formatCurrency(discount)}</span>
          </div>
        ) : null}
        {roundOff !== 0 ? (
          <div className="flex justify-between text-muted-foreground">
            <span>{t("roundOffLine")}</span>
            <span className="tabular-nums">
              {roundOff > 0 ? "+" : "−"}
              {formatCurrency(Math.abs(roundOff))}
            </span>
          </div>
        ) : null}
        <div className={cn("flex items-baseline justify-between", (discount > 0 || roundOff !== 0) && "mt-1 border-t border-border pt-2")}>
          <span className="text-sm font-medium text-muted-foreground">{t("netPayable")}</span>
          <span className="font-heading text-2xl font-semibold tabular-nums">{formatCurrency(total)}</span>
        </div>
        <p className="text-right text-[0.6875rem] text-muted-foreground tabular-nums">{tb("gstIncluded", { amount: formatCurrency(gstTotal) })}</p>
        {balanceDue > 0 ? (
          <div className="flex justify-between font-medium text-warning">
            <span>{tb("balanceDue")}</span>
            <span className="tabular-nums">{formatCurrency(balanceDue)}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
