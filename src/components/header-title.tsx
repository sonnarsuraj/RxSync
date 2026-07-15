"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

const ROUTE_KEYS: Array<[string, string]> = [
  ["/dashboard/inventory", "inventory"],
  ["/dashboard/billing", "billing"],
  ["/dashboard/purchases", "purchases"],
  ["/dashboard/customers", "customers"],
  ["/dashboard/suppliers", "suppliers"],
  ["/dashboard/reports", "reports"],
];

export function HeaderTitle() {
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const tCommon = useTranslations("Common");

  if (pathname === "/dashboard/settings") return <>{tCommon("settings")}</>;
  if (/^\/dashboard\/customers\/[^/]+$/.test(pathname)) return <>{t("customerDetail")}</>;

  const match = ROUTE_KEYS.find(([prefix]) => pathname.startsWith(prefix));
  if (match) return <>{t(match[1])}</>;

  return <>{t("dashboard")}</>;
}
