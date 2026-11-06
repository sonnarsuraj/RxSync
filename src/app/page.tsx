import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { LandingPage } from "@/components/landing/landing-page";

export const metadata: Metadata = {
  title: "RxSync — Pharmacy Billing, Stock & GST Software for Indian Medical Stores",
  description:
    "Billing, expiry alerts, Udhaar and GST invoices for Indian pharmacies. In English, Hindi and Marathi. Start your 14-day free trial.",
  alternates: { canonical: "/", languages: { en: "/", hi: "/hi", mr: "/mr", "x-default": "/" } },
  openGraph: {
    title: "RxSync — Pharmacy Billing, Stock & GST Software for Indian Medical Stores",
    description: "Billing, expiry alerts, Udhaar and GST invoices for Indian pharmacies. 14-day free trial, no card.",
    url: "/",
    siteName: "RxSync",
    type: "website",
    locale: "en_IN",
  },
};

export default async function Home() {
  const profile = await getCurrentProfile();

  // Signed-in users go straight to their workspace; the landing page is for visitors.
  if (profile) {
    redirect(profile.role === "platform_admin" ? "/admin" : "/dashboard");
  }

  return <LandingPage />;
}
