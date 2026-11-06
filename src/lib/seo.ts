import { getAppBaseUrl } from "@/lib/app-url";
export { LANDING_PATH } from "@/lib/seo-paths";

/**
 * Everything search engines see is built from this one address. On a custom domain, set APP_URL once and the
 * canonical links, sitemap, robots file, structured data and llms.txt all move with it.
 */
export const siteUrl = () => getAppBaseUrl();

/** Pages a visitor can read without signing in, for the sitemap. */
export const PUBLIC_PAGES = ["/", "/hi", "/mr", "/marg-alternative", "/signup", "/faq", "/terms", "/privacy"] as const;

/** Areas that need a login or hold private data: kept out of search results. */
export const PRIVATE_PATHS = [
  "/dashboard",
  "/admin",
  "/api",
  "/pay",
  "/onboarding",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/session-conflict",
  "/accept-terms",
  "/trial-ended",
  "/account-suspended",
  "/subscription-receipt",
  "/login",
];

/** Safe to place inside a <script type="application/ld+json"> tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
