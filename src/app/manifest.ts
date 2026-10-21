import type { MetadataRoute } from "next";

/**
 * Makes RxSync installable ("Add to Home screen" / "Install app") on phones, tablets and
 * desktop Chrome/Edge: its own icon, no browser bar, and quick actions on long-press. It does
 * NOT make the app work offline: billing still needs the internet (no service worker on purpose).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RxSync — Pharmacy Management",
    short_name: "RxSync",
    description: "Billing, stock, GST and Udhaar for your medical store.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#059669",
    icons: [
      { src: "/icons/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New sale", url: "/dashboard/billing", icons: [{ src: "/icons/pwa-192.png", sizes: "192x192" }] },
      { name: "Inventory", url: "/dashboard/inventory", icons: [{ src: "/icons/pwa-192.png", sizes: "192x192" }] },
      { name: "Purchases", url: "/dashboard/purchases/new", icons: [{ src: "/icons/pwa-192.png", sizes: "192x192" }] },
    ],
  };
}
