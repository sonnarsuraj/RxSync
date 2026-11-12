import { Suspense } from "react";
import { getAppBaseUrl } from "@/lib/app-url";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { Toaster } from "@/components/ui/sonner";
import { NavigationProgress } from "@/components/navigation-progress";
import { ThemeProvider } from "@/components/theme-provider";
import { ScrollToTop } from "@/components/scroll-to-top";
import "./globals.css";

const bricolage = localFont({
  src: "../fonts/BricolageGrotesque-latin-wght.woff2",
  weight: "200 800",
  variable: "--font-bricolage",
  display: "swap",
});

const inter = localFont({
  src: "../fonts/Inter-latin-wght.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  // Every relative address in page metadata (canonical, share image) resolves against this. Set APP_URL on a custom domain.
  metadataBase: new URL(getAppBaseUrl()),
  title: "RxSync — Pharmacy Management",
  description: "Inventory, billing, and store management for pharmacies.",
  icons: {
    icon: [
      { url: "/icon.png?v=3", type: "image/png" },
      { url: "/favicon.ico?v=3" },
    ],
    apple: "/apple-touch-icon.png?v=3",
  },
  // iOS "Add to Home Screen": launches full-screen under its own name.
  appleWebApp: { capable: true, title: "RxSync", statusBarStyle: "default" },
};

// Colours the browser bar / splash on phones to match the app.
export const viewport: Viewport = {
  themeColor: "#ffffff",
  // Without this, env(safe-area-inset-*) is always 0 on iPhones, so the bottom-nav / checkout-bar padding
  // that clears the home indicator does nothing. The side padding in globals.css keeps content off the notch.
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`h-full font-sans ${bricolage.variable} ${inter.variable}`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <NextIntlClientProvider messages={messages} locale={locale}>
          <ThemeProvider>
            {/* useSearchParams needs a Suspense boundary to keep pages static-capable. */}
            <Suspense fallback={null}>
              <NavigationProgress />
            </Suspense>
            {children}
            <Toaster />
            <Suspense fallback={null}>
              <ScrollToTop />
            </Suspense>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
