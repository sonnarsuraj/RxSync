"use client";

import { type ReactNode } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { HubTabPill } from "./hub-tab-context";

function FollowUpPill({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-white/70 px-2.5 py-0.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-white dark:border-amber-400/40 dark:bg-transparent dark:text-amber-200">
      {children} <span aria-hidden>→</span>
    </Link>
  );
}

/**
 * One calm amber line that says what needs doing today, with pills that jump to the matching Operations Hub tab.
 * Refills load after the rest of the page, so their text and pill arrive as slots and appear when ready.
 */
export function AttentionStrip({
  lowStockCount,
  expiring30,
  returnWindowCount,
  refillsText,
  refillsPill,
  followUps,
}: {
  lowStockCount: number;
  expiring30: number;
  returnWindowCount: number;
  refillsText: ReactNode;
  refillsPill: ReactNode;
  /** Cheques due, promises to pay due, licences expiring: shown as links to where they are handled. */
  followUps: { cheques: number; promises: number; licences: number };
}) {
  const t = useTranslations("DashboardDesktop");

  // Show the strip whenever there are low-stock items, expiring batches, refills due, or returnable batches
  const followUpCount = followUps.cheques + followUps.promises + followUps.licences;
  const hasAlerts = lowStockCount > 0 || expiring30 > 0 || !!refillsText || returnWindowCount > 0 || followUpCount > 0;
  if (!hasAlerts) return null;

  const parts: string[] = [];
  if (lowStockCount > 0) parts.push(t("lowStockText", { count: lowStockCount }));
  if (expiring30 > 0) parts.push(t("expiringText", { count: expiring30 }));
  if (followUps.cheques > 0) parts.push(t("chequesText", { count: followUps.cheques }));
  if (followUps.promises > 0) parts.push(t("promisesText", { count: followUps.promises }));
  if (followUps.licences > 0) parts.push(t("licencesText", { count: followUps.licences }));

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
      <p className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5">
        <span className="mr-1 size-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
        <strong className="font-semibold">{t("needsAttention")}</strong>
        {parts.length > 0 ? <span>{parts.join(" • ")}</span> : !refillsText && returnWindowCount > 0 ? <span>{t("returnsShort")}</span> : null}
        {refillsText}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {returnWindowCount > 0 ? <HubTabPill tab="returns">{t("pillReturns", { count: returnWindowCount })}</HubTabPill> : null}
        {refillsPill}
        {followUps.cheques > 0 ? <FollowUpPill href="/dashboard/accounts/cheques">{t("pillCheques")}</FollowUpPill> : null}
        {followUps.promises > 0 ? <FollowUpPill href="/dashboard/customers/promises">{t("pillPromises")}</FollowUpPill> : null}
        {followUps.licences > 0 ? <FollowUpPill href="/dashboard/compliance/licences">{t("pillLicences")}</FollowUpPill> : null}
        {lowStockCount > 0 ? <HubTabPill tab="lowStock">{t("pillReorder", { count: lowStockCount })}</HubTabPill> : null}
      </div>
    </div>
  );
}
