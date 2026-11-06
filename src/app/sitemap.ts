import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, siteUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const languages = { en: `${base}/`, hi: `${base}/hi`, mr: `${base}/mr`, "x-default": `${base}/` };
  const landing = new Set(["/", "/hi", "/mr"]);
  return PUBLIC_PAGES.map((path) => ({
    url: path === "/" ? `${base}/` : `${base}${path}`,
    changeFrequency: path === "/" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : landing.has(path) || path === "/marg-alternative" ? 0.8 : 0.5,
    // The three language versions of the landing page point at each other.
    ...(landing.has(path) ? { alternates: { languages } } : {}),
  }));
}
