"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";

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

function getParentRoute(pathname: string): { href: string; label: string } | null {
  if (!pathname) return null;

  // Customer sub-routes
  const customerReceiptMatch = pathname.match(/^\/dashboard\/customers\/(\d+)\/receipt\/\d+$/);
  if (customerReceiptMatch) {
    return { href: `/dashboard/customers/${customerReceiptMatch[1]}`, label: "Customer" };
  }
  if (/^\/dashboard\/customers\/[^/]+$/.test(pathname)) {
    return { href: "/dashboard/customers", label: "Customers" };
  }

  // Supplier sub-routes
  if (/^\/dashboard\/suppliers\/[^/]+$/.test(pathname)) {
    return { href: "/dashboard/suppliers", label: "Suppliers" };
  }

  // Purchase sub-routes
  if (/^\/dashboard\/purchases\/(new|\d+\/edit)$/.test(pathname)) {
    return { href: "/dashboard/purchases", label: "Purchases" };
  }

  // Sales / Invoice sub-routes
  const saleSubMatch = pathname.match(/^\/dashboard\/sales\/(\d+)\/(invoice\/receipt|edit)$/);
  if (saleSubMatch) {
    return { href: `/dashboard/sales/${saleSubMatch[1]}/invoice`, label: "Invoice" };
  }
  if (/^\/dashboard\/sales\/\d+\/invoice$/.test(pathname)) {
    return { href: "/dashboard/daily-collection", label: "Bills" };
  }

  // Inventory sub-routes
  if (/^\/dashboard\/inventory\/(stock-count|labels|gst-check)$/.test(pathname)) {
    return { href: "/dashboard/inventory", label: "Inventory" };
  }

  // Credit notes
  if (/^\/dashboard\/credit-notes\/sale\/\d+$/.test(pathname)) {
    return { href: "/dashboard/daily-collection", label: "Bills" };
  }
  if (/^\/dashboard\/credit-notes\/purchase\/\d+$/.test(pathname)) {
    return { href: "/dashboard/purchases", label: "Purchases" };
  }

  // Admin sub-routes
  if (/^\/admin\/stores\/[^/]+$/.test(pathname)) {
    return { href: "/admin/stores", label: "Stores" };
  }

  return null;
}

export function HeaderTitle() {
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");

  const parent = getParentRoute(pathname ?? "");

  const renderContent = () => {
    if (pathname?.startsWith("/admin")) {
      const adminMatch = ADMIN_ROUTE_LABELS.find(([prefix]) => pathname.startsWith(prefix));
      return adminMatch ? adminMatch[1] : "Overview";
    }

    if (pathname === "/dashboard/settings") return tCommon("settings");

    // Specific sub-page titles
    if (/^\/dashboard\/customers\/\d+\/receipt\/\d+$/.test(pathname)) return "Payment Receipt";
    if (/^\/dashboard\/customers\/[^/]+$/.test(pathname)) return t("customerDetail");
    if (/^\/dashboard\/suppliers\/[^/]+$/.test(pathname)) return "Supplier";
    if (pathname === "/dashboard/purchases/new") return "New Purchase";
    if (/^\/dashboard\/purchases\/\d+\/edit$/.test(pathname)) return "Edit Purchase";
    if (/^\/dashboard\/sales\/\d+\/edit$/.test(pathname)) return "Edit Bill";
    if (/^\/dashboard\/sales\/\d+\/invoice\/receipt$/.test(pathname)) return "Thermal Receipt";
    if (pathname === "/dashboard/inventory/stock-count") return "Stock Count";
    if (pathname === "/dashboard/inventory/labels") return "Barcode Labels";
    if (pathname === "/dashboard/inventory/gst-check") return "GST Rate Audit";

    const match = ROUTE_KEYS.find(([prefix]) => pathname.startsWith(prefix));
    if (match) return t(match[1]);

    return t("dashboard");
  };

  const titleText = renderContent();

  if (!parent) {
    return <>{titleText}</>;
  }

  return (
    <span className="flex items-center gap-2 min-w-0">
      <Link
        href={parent.href}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-muted/60 text-foreground transition-all hover:bg-muted active:scale-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={`Back to ${parent.label}`}
        aria-label={`Back to ${parent.label}`}
      >
        <ArrowLeft className="size-4 shrink-0 transition-transform hover:-translate-x-0.5" />
      </Link>
      <span className="truncate">{titleText}</span>
    </span>
  );
}

