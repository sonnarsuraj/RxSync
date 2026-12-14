import { getLandingCopy } from "@/components/landing/landing-copy";
import { PLAN_PRICE } from "@/lib/plans";
import { jsonLd, siteUrl } from "@/lib/seo";

/**
 * Structured data for search engines and AI assistants: who RxSync is, what it costs, and the FAQ. Only facts that are
 * on the page itself. There is deliberately no rating or review markup: none exists yet, and inventing it is against
 * Google's rules.
 */
export function LandingJsonLd({ locale }: { locale: string }) {
  const c = getLandingCopy(locale);
  const base = siteUrl();
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "RxSync",
      url: base,
      logo: `${base}/icon.png`,
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "RxSync",
      url: base,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web browser (computer, tablet, phone), Windows 10/11",
      description: c.hero.sub,
      inLanguage: ["en", "hi", "mr"],
      offers: [
        { "@type": "Offer", name: "6 months", price: PLAN_PRICE["6m"], priceCurrency: "INR" },
        { "@type": "Offer", name: "12 months", price: PLAN_PRICE["12m"], priceCurrency: "INR" },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: c.faq.items.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ];
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data) }} />;
}
