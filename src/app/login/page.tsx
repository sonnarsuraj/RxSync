import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { ShieldCheck, Zap, ArrowLeft, CheckCircle2, Store } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { BrandLogo } from "@/components/brand-logo";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const { next, email } = await searchParams;
  const t = await getTranslations("Auth");

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background text-foreground overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      {/* Background Decorative Ambient Glows */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-primary/5 blur-3xl" />

      {/* Top Floating Navbar */}
      <header className="w-full max-w-5xl flex items-center justify-between z-20 pb-4 border-b border-border/40">
        <Link href="/" className="flex items-center gap-2.5 group">
          <BrandLogo size="md" priority />
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            POS ERP
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>
          <div className="flex items-center gap-2">
            <SupportWhatsAppLink variant="text" note="I am having trouble logging in." className="max-sm:hidden" />
            <SupportWhatsAppLink variant="icon" note="I am having trouble logging in." className="sm:hidden" />
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>

      {/* Main Glassmorphic Login Card */}
      <main className="my-auto w-full max-w-[420px] flex flex-col gap-6 z-20 pt-4 pb-6">
        <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-8 shadow-xl shadow-primary/5 flex flex-col gap-5 backdrop-blur-md relative overflow-hidden">
          {/* Top Brand Tagline */}
          <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] font-bold text-primary uppercase tracking-wider">
              <Store className="h-3.5 w-3.5" />
              Pharmacy Store Owner Portal
            </div>

            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
              Sign In to Your Account
            </h1>
            <p className="text-xs text-muted-foreground max-w-[280px]">
              Access your live billing counter, stock inventory, and GST reports.
            </p>
          </div>

          {/* Form Component */}
          <LoginForm next={next} defaultEmail={email} />

          {/* Micro Feature Highlights Strip */}
          <div className="grid grid-cols-3 gap-1.5 pt-3 border-t border-border/60 text-[10px] font-semibold text-muted-foreground text-center">
            <div className="rounded-lg bg-secondary/50 p-1.5 border border-border/40 flex flex-col items-center justify-center">
              <Zap className="h-3.5 w-3.5 text-primary mb-0.5" />
              <span>GST Billing</span>
            </div>
            <div className="rounded-lg bg-secondary/50 p-1.5 border border-border/40 flex flex-col items-center justify-center">
              <ShieldCheck className="h-3.5 w-3.5 text-primary mb-0.5" />
              <span>FEFO Expiry</span>
            </div>
            <div className="rounded-lg bg-secondary/50 p-1.5 border border-border/40 flex flex-col items-center justify-center">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary mb-0.5" />
              <span>GSTR Exports</span>
            </div>
          </div>
        </div>

        {/* Footer Navigation Links */}
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-xs text-muted-foreground">
            {t("noAccountYet")}{" "}
            <Link href="/signup" className="font-bold text-primary hover:underline underline-offset-2">
              Start 14-Day Free Trial
            </Link>
          </p>

          <p className="text-[11px] text-muted-foreground">
            <Link href="/faq" className="hover:text-foreground transition-colors underline underline-offset-2">
              {t("faqLinkText")}
            </Link>
          </p>
        </div>
      </main>

      {/* Security Footer */}
      <footer className="w-full max-w-5xl flex items-center justify-between text-[11px] text-muted-foreground z-20 pt-2 border-t border-border/40">
        <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{t("footerDataNote")}</span>
        </div>
      </footer>
    </div>
  );
}
