"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";

const ROUTE_KEYS: Array<[string, string]> = [
  ["/dashboard/accounts/cash-book", "accCashBook"],
  ["/dashboard/accounts/cheques", "accCheques"],
  ["/dashboard/accounts/gst-export", "accGstExport"],
  ["/dashboard/accounts/payables", "accPayables"],
  ["/dashboard/accounts", "accounts"],
  ["/dashboard/customers/promises", "custPromises"],
  ["/dashboard/customers/birthdays", "custBirthdays"],
  ["/dashboard/customers/feedback", "custFeedback"],
  ["/dashboard/customers/health-services", "custHealth"],
  ["/dashboard/digest", "digest"],
  ["/dashboard/backup", "backup"],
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
  ["/dashboard/orders", "orders"],
  ["/dashboard/insights/profit-loss", "insightProfitLoss"],
  ["/dashboard/insights/margins", "insightMargins"],
  ["/dashboard/insights/doctors", "insightDoctors"],
  ["/dashboard/insights/expense-trends", "insightExpenseTrends"],
  ["/dashboard/insights/dead-stock", "insightDeadStock"],
  ["/dashboard/insights/abc", "insightAbc"],
  ["/dashboard/insights/valuation", "insightValuation"],
  ["/dashboard/insights/expiry-markdown", "insightExpiryMarkdown"],
  ["/dashboard/insights", "insights"],
  ["/dashboard/compliance", "compliance"],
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
  ["/admin/emails", "Emails"],
  ["/admin/audit-logs", "Audit Logs"],
  ["/admin/catalog", "Master Catalog"],
  ["/admin/analytics", "Analytics"],
  ["/admin/announcements", "Announcements"],
  ["/admin/feedback", "Feedback"],
  ["/admin/errors", "Errors"],
];

// Where the back arrow goes when the page was opened directly (or came from a form). `labelKey` is a Nav.* translation
// key, so the arrow's tooltip/aria-label is translated; admin pages are plain English like the rest of /admin.
type Parent = { href: string; labelKey: string } | { href: string; label: string };

// The bills list is the "Billing History" link in the sidebar (Reports > Invoices), not Daily Collection.
const BILLS_HREF = "/dashboard/reports?tab=invoices";

function getParentRoute(pathname: string): Parent | null {
  const customerReceipt = pathname.match(/^\/dashboard\/customers\/(\d+)\/receipt\/\d+$/);
  if (customerReceipt) return { href: `/dashboard/customers/${customerReceipt[1]}`, labelKey: "customerDetail" };
  if (/^\/dashboard\/customers\/[^/]+$/.test(pathname)) return { href: "/dashboard/customers", labelKey: "customers" };

  if (/^\/dashboard\/suppliers\/[^/]+\/visit$/.test(pathname)) return { href: pathname.replace(/\/visit$/, ""), labelKey: "supplierDetail" };
  if (/^\/dashboard\/suppliers\/[^/]+$/.test(pathname)) return { href: "/dashboard/suppliers", labelKey: "suppliers" };

  if (/^\/dashboard\/purchases\/(new|\d+\/edit)$/.test(pathname)) return { href: "/dashboard/purchases", labelKey: "purchases" };

  const saleSub = pathname.match(/^\/dashboard\/sales\/(\d+)\/(invoice\/receipt|edit)$/);
  if (saleSub) return { href: `/dashboard/sales/${saleSub[1]}/invoice`, labelKey: "invoice" };
  if (/^\/dashboard\/sales\/\d+\/invoice$/.test(pathname)) return { href: BILLS_HREF, labelKey: "bills" };

  if (/^\/dashboard\/inventory\/(stock-count|labels|gst-check)$/.test(pathname)) return { href: "/dashboard/inventory", labelKey: "inventory" };

  if (/^\/dashboard\/credit-notes\/sale\/\d+$/.test(pathname)) return { href: BILLS_HREF, labelKey: "bills" };
  if (/^\/dashboard\/credit-notes\/purchase\/\d+$/.test(pathname)) return { href: "/dashboard/purchases", labelKey: "purchases" };
  if (/^\/dashboard\/credit-notes\/supplier\/\d+$/.test(pathname)) return { href: "/dashboard/suppliers", labelKey: "suppliers" };

  if (/^\/admin\/stores\/[^/]+$/.test(pathname)) return { href: "/admin/stores", label: "Stores" };

  return null;
}

export function HeaderTitle() {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");
  const tStockCount = useTranslations("StockCount");
  const tLabels = useTranslations("Labels");
  const tGstCheck = useTranslations("GstCheck");
  const tSupplierReturn = useTranslations("SupplierReturn");

  // This header stays mounted while the user moves around, so it can remember the page they came from. A Back that
  // always jumped to a fixed list threw away their place (customer page -> invoice -> Back landed on the bills list).
  const lastPath = useRef<string | null>(null);
  const prevPath = useRef<string | null>(null);
  useEffect(() => {
    if (lastPath.current !== (pathname ?? null)) {
      prevPath.current = lastPath.current;
      lastPath.current = pathname ?? null;
    }
  }, [pathname]);

  const parent = getParentRoute(pathname ?? "");

  function handleBack(event: MouseEvent<HTMLAnchorElement>) {
    const prev = prevPath.current;
    // Use real history when the previous screen was a normal page inside the app. Not after a form (edit/new), which
    // would send the user back into the form they just saved: the fixed parent is the better place then.
    const cameFromAppPage = !!prev && prev !== pathname && /^\/(dashboard|admin)(\/|$)/.test(prev) && !/\/(edit|new)$/.test(prev);
    if (cameFromAppPage) {
      event.preventDefault();
      router.back();
    }
  }

  const renderTitle = () => {
    if (!pathname) return t("dashboard");

    // admin/page.tsx (the /admin overview route) renders its own large "Platform
    // Control Center" heading in the page body — this sticky header deliberately
    // shows a different, shorter label ("Overview", matching its own sidebar nav
    // item) rather than repeating that same text a second time on screen.
    if (pathname.startsWith("/admin")) {
      const adminMatch = ADMIN_ROUTE_LABELS.find(([prefix]) => pathname.startsWith(prefix));
      return adminMatch ? adminMatch[1] : "Overview";
    }

    if (pathname === "/dashboard/settings") return tCommon("settings");

    if (/^\/dashboard\/customers\/\d+\/receipt\/\d+$/.test(pathname)) return t("paymentReceipt");
    if (/^\/dashboard\/customers\/(?!promises$|birthdays$|feedback$|health-services$|import$|opening-balances$)[^/]+$/.test(pathname)) return t("customerDetail");
    if (pathname === "/dashboard/suppliers/return") return tSupplierReturn("title");
    if (/^\/dashboard\/suppliers\/[^/]+\/visit$/.test(pathname)) return t("salesmanVisit");
    if (/^\/dashboard\/suppliers\/[^/]+$/.test(pathname)) return t("supplierDetail");
    if (pathname === "/dashboard/purchases/new") return t("newPurchase");
    if (/^\/dashboard\/purchases\/\d+\/edit$/.test(pathname)) return t("editPurchase");
    if (/^\/dashboard\/sales\/\d+\/edit$/.test(pathname)) return t("editBill");
    if (/^\/dashboard\/sales\/\d+\/invoice\/receipt$/.test(pathname)) return t("thermalReceipt");
    if (pathname === "/dashboard/inventory/stock-count") return tStockCount("title");
    if (pathname === "/dashboard/inventory/labels") return tLabels("title");
    if (pathname === "/dashboard/inventory/gst-check") return tGstCheck("title");

    const match = ROUTE_KEYS.find(([prefix]) => pathname.startsWith(prefix));
    if (match) return t(match[1]);

    return t("dashboard");
  };

  const title = renderTitle();
  if (!parent) return <>{title}</>;

  const parentLabel = "labelKey" in parent ? t(parent.labelKey) : parent.label;
  const backText = "labelKey" in parent ? t("backTo", { page: parentLabel }) : `Back to ${parentLabel}`;

  return (
    <span className="flex min-w-0 items-center gap-2">
      <Link
        href={parent.href}
        onClick={handleBack}
        className="inline-flex size-9 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-border/80 bg-muted/60 text-foreground transition-all hover:bg-muted active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={backText}
        aria-label={backText}
      >
        <ArrowLeft className="size-4 shrink-0" />
      </Link>
      <span className="truncate">{title}</span>
    </span>
  );
}
