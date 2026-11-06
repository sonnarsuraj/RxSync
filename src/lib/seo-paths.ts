import type { Locale } from "@/i18n/config";

/** Where the public landing page lives for each language (English stays on the home address). Safe for client code. */
export const LANDING_PATH: Record<Locale, string> = { en: "/", hi: "/hi", mr: "/mr" };
