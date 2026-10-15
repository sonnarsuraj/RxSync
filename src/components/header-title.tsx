"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const ROUTE_KEYS: Array<[string, string]> = [
  ["/dashboard/sales", "invoice"],
  ["/dashboard/credit-notes", "creditNote"],
  ["/dashboard/daily-collection", "dailyCollection"],
  ["/dashboard/gross-profit", "grossProfit"],
  ["/dashboard/expenses", "expenses"],
  ["/dashboard/outstanding", "outstanding"],
  ["/dashboard/refills", "refills"],
  ["/dashboard/ledger", "ledger"],
  ["/dashboard/activity", "activityLog"],
  ["/dashboard/feedback", "feedback"],
  ["/dashboard/inventory", "inventory"],
  ["/dashboard/billing", "billing"],
  ["/dashboard/purchases", "purchases"],
  ["/dashboard/customers", "customers"],
  ["/dashboard/suppliers", "suppliers"],
  ["/dashboard/reports", "reports"],
];

// Admin section is intentionally plain-English, not localized — matches
// admin-sidebar.tsx's own nav labels and this app's established Admin.*
// i18n convention (single-admin-user surface). Longer/more-specific prefixes
// first so e.g. "/admin/stores" doesn't fall through past a shorter match.
const ADMIN_ROUTE_LABELS: Array<[string, string]> = [
  ["/admin/stores", "Stores"],
  ["/admin/payments", "Payments"],
  ["/admin/health", "Store Health"],
  ["/admin/system", "Platform Limits"],
  ["/admin/emails", "Email Management"],
  ["/admin/audit-logs", "Audit Logs"],
  ["/admin/catalog", "Master Catalog"],
  ["/admin/analytics", "Analytics"],
  ["/admin/announcements", "Announcements"],
  ["/admin/feedback", "Feedback"],
];

export function HeaderTitle() {
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");

  // admin/page.tsx (the /admin overview route) renders its own large "Platform
  // Control Center" heading in the page body — this sticky header deliberately
  // shows a different, shorter label ("Overview", matching its own sidebar nav
  // item) rather than repeating that same text a second time on screen.
  if (pathname?.startsWith("/admin")) {
    const adminMatch = ADMIN_ROUTE_LABELS.find(([prefix]) => pathname.startsWith(prefix));
    return <>{adminMatch ? adminMatch[1] : "Overview"}</>;
  }

  if (pathname === "/dashboard/settings") return <>{tCommon("settings")}</>;
  if (/^\/dashboard\/customers\/[^/]+$/.test(pathname)) return <>{t("customerDetail")}</>;

  const match = ROUTE_KEYS.find(([prefix]) => pathname.startsWith(prefix));
  if (match) return <>{t(match[1])}</>;

  return <>{t("dashboard")}</>;
}
