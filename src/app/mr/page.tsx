import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { getLandingCopy } from "@/components/landing/landing-copy";
import { LandingPage } from "@/components/landing/landing-page";

const c = getLandingCopy("mr");

export const metadata: Metadata = {
  title: `RxSync — ${c.hero.title}`,
  description: c.hero.sub,
  alternates: { canonical: "/mr", languages: { en: "/", hi: "/hi", mr: "/mr", "x-default": "/" } },
  openGraph: { title: `RxSync — ${c.hero.title}`, description: c.hero.sub, url: "/mr", locale: "mr_IN", type: "website" },
};

// The Marathi landing page has its own address so search engines can list it. The language is set from the address.
export default async function MarathiHome() {
  const profile = await getCurrentProfile();
  if (profile) redirect(profile.role === "platform_admin" ? "/admin" : "/dashboard");
  return <LandingPage />;
}
