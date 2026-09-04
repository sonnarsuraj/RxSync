import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { ShieldCheck, ArrowLeft, Rocket, CheckCircle2 } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SignupForm } from "./signup-form";

export default async function SignupPage() {
  const t = await getTranslations("Auth");

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-between bg-background text-foreground overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      {/* Background Decorative Ambient Glows */}
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-primary/5 blur-3xl" />

      {/* Top Floating Navbar */}
      <header className="w-full max-w-5xl flex items-center justify-between z-20 pb-4 border-b border-border/40">
        <Link href="/" className="flex items-center gap-2 group">
          <p className="font-heading text-xl sm:text-2xl font-black tracking-tight text-foreground">
            Rx<span className="text-[#84cc16]">Sync</span>
          </p>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            14-Day Free Trial
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>
          <div className="flex items-center gap-1">
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>

      {/* Main Glassmorphic Signup Card */}
      <main className="my-auto w-full max-w-[450px] flex flex-col gap-5 z-20 pt-4 pb-6">
        <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-8 shadow-xl shadow-primary/5 flex flex-col gap-5 backdrop-blur-md relative overflow-hidden">
          {/* Top Brand Tagline */}
          <div className="flex flex-col items-center gap-2 text-center border-b border-border/60 pb-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] font-bold text-primary uppercase tracking-wider">
              <Rocket className="h-3.5 w-3.5" />
              Instant 30-Second Account Setup
            </div>

            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
              Start Your 14-Day Free Trial
            </h1>
            <p className="text-xs text-muted-foreground max-w-[320px]">
              No credit card required. Pre-configured with Indian pharma GST settings & 200,000+ medicine database.
            </p>
          </div>

          {/* Signup Form */}
          <SignupForm />
        </div>

        {/* Footer Navigation Link */}
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-xs text-muted-foreground">
            {t("alreadyHaveAccount")}{" "}
            <Link href="/login" className="font-bold text-primary hover:underline underline-offset-2">
              {t("logInLink")}
            </Link>
          </p>
        </div>
      </main>

      {/* Security Footer */}
      <footer className="w-full max-w-5xl flex items-center justify-between text-[11px] text-muted-foreground z-20 pt-2 border-t border-border/40">
        <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>256-Bit Encrypted Portal</span>
        </div>
      </footer>
    </div>
  );
}
