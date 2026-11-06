import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getLandingCopy } from "@/components/landing/landing-copy";
import { LandingPage } from "@/components/landing/landing-page";

const c = getLandingCopy("hi");

export const metadata: Metadata = {
  title: `RxSync — ${c.hero.title}`,
  description: c.hero.sub,
  alternates: { canonical: "/hi", languages: { en: "/", hi: "/hi", mr: "/mr", "x-default": "/" } },
  openGraph: { title: `RxSync — ${c.hero.title}`, description: c.hero.sub, url: "/hi", locale: "hi_IN", type: "website" },
};

// The Hindi landing page has its own address so search engines can list it. The language itself is set from the
// address (see the proxy and i18n/request.ts), so the whole page, including the <html lang>, is Hindi.
export default async function HindiHome() {
  const profile = await getCurrentProfile();
  if (profile) redirect(profile.role === "platform_admin" ? "/admin" : "/dashboard");
  return <LandingPage />;
}
