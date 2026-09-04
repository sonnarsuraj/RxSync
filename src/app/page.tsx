import { redirect } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Pill,
  ShieldCheck,
  Crown,
  Syringe,
  Calculator,
  UserRound,
  Rocket,
  Lock,
} from "lucide-react";
import { getCurrentProfile } from "@/lib/auth/get-profile";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Button } from "@/components/ui/button";
import { LandingJourney } from "./landing-journey";
import { LandingFAQ } from "./landing-faq";
import { HeroBannerSlider } from "./hero-banner-slider";
import { FullBillDemoWidget } from "./full-bill-demo-widget";
import { PharmacyCalculatorWidget } from "./pharmacy-calculator-widget";
import { TabbedFeaturesWidget } from "./tabbed-features-widget";
import { InteractiveBeforeAfter } from "./interactive-before-after";

const NAV_LINKS = [
  { href: "#hero", label: "Overview" },
  { href: "#demo", label: "Live Demo" },
  { href: "#journey", label: "How it Works" },
  { href: "#features-tabbed", label: "Features" },
  { href: "#calculator", label: "Savings Calculator" },
  { href: "#before-after", label: "Before & After" },
  { href: "#roles", label: "Team Roles" },
  { href: "#faq", label: "FAQ" },
];

export default async function Home() {
  const profile = await getCurrentProfile();

  if (profile) {
    redirect(profile.role === "platform_admin" ? "/admin" : "/dashboard");
  }

  return (
    <div className="h-screen w-full overflow-y-auto snap-y snap-mandatory scroll-smooth bg-background text-foreground selection:bg-primary/20">
      {/* Top Header Navigation Bar — unified full-width glass header */}
      <header className="fixed top-0 left-0 right-0 z-50 w-full border-b border-white/10 bg-black/60 backdrop-blur-xl transition-all">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-8">
          {/* Brand Logo & Live Badge */}
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2 group">
              <p className="font-heading text-xl sm:text-2xl font-black tracking-tight text-white">
                Rx<span className="text-[#84cc16]">Sync</span>
              </p>
            </Link>

            <span className="hidden items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-extrabold text-emerald-400 sm:inline-flex backdrop-blur-md shadow-xs">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              Pharmacy ERP 2.0
            </span>
          </div>

          {/* Floating Nav Items */}
          <nav className="hidden items-center gap-1 text-xs font-semibold text-gray-300 lg:flex">
            {NAV_LINKS.slice(1).map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-gray-200 transition-all hover:bg-white/10 hover:text-white whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Action Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1 text-white">
              <LanguageSwitcher compact />
            </div>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-md transition-colors"
            >
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              <span>Sign In</span>
            </Link>

            <Button
              size="sm"
              render={<Link href="/signup" />}
              className="hidden sm:inline-flex font-bold rounded-full bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 cursor-pointer text-xs shadow-md shadow-primary/20 transition-transform hover:scale-105 px-4 py-2"
            >
              <Rocket className="h-3.5 w-3.5" />
              Start Free
            </Button>
          </div>
        </div>
      </header>

      {/* ==================== 1. HERO SECTION ==================== */}
      <section id="hero" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full h-screen min-h-screen relative overflow-hidden bg-black">
        <HeroBannerSlider />
      </section>

      {/* ==================== 2. COMPLETE POS BILL SIMULATOR ==================== */}
      <section id="demo" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-center bg-secondary/40 px-4 py-8 sm:px-10 sm:py-12 border-y border-border/60">
        <div className="mx-auto w-full max-w-5xl">
          <div className="mb-4 sm:mb-6 flex flex-col items-center gap-1.5 text-center">
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
              LIVE INTERACTIVE DEMO
            </span>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Experience Counter Billing in Action
            </h2>
            <p className="max-w-md text-xs sm:text-sm text-muted-foreground">
              Try selecting a customer, scanning medicines, calculating GST & FEFO batches, and generating a tax invoice.
            </p>
          </div>

          <FullBillDemoWidget />
        </div>
      </section>

      {/* ==================== 3. 5-STEP WORKFLOW JOURNEY ==================== */}
      <section id="journey" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-center bg-background px-4 py-8 sm:px-10 sm:py-12">
        <div className="mx-auto w-full max-w-4xl flex flex-col items-center">
          <span className="mb-1 text-center text-[11px] font-bold uppercase tracking-widest text-primary">
            SIMPLE ONBOARDING
          </span>
          <h2 className="mb-1.5 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            How RxSync Works
          </h2>
          <p className="mb-6 sm:mb-8 text-center text-xs sm:text-sm text-muted-foreground max-w-md">
            From account creation to your first printed bill in under 5 minutes.
          </p>
          
          <LandingJourney />
        </div>
      </section>

      {/* ==================== 4. TABBED FEATURES MATRIX ==================== */}
      <section id="features-tabbed" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-center bg-secondary/40 px-4 py-8 sm:px-10 sm:py-12 border-y border-border/60">
        <div className="mx-auto w-full max-w-6xl">
          <div className="mb-6 sm:mb-8 flex flex-col items-center gap-1.5 text-center">
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
              CORE CAPABILITIES
            </span>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Built for Counter Ergonomics
            </h2>
            <p className="max-w-lg text-xs sm:text-sm text-muted-foreground">
              Explore how FEFO expiry protection, WhatsApp udhaar receipts, GST math, and Schedule H registers work seamlessly.
            </p>
          </div>

          <TabbedFeaturesWidget />
        </div>
      </section>

      {/* ==================== 5. ROI & SAVINGS CALCULATOR ==================== */}
      <section id="calculator" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-center bg-background px-4 py-8 sm:px-10 sm:py-12">
        <div className="mx-auto max-w-6xl w-full">
          <div className="mb-6 sm:mb-8 flex flex-col items-center gap-1.5 text-center">
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
              FINANCIAL RECOVERY
            </span>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Calculate Monthly Time & Stock Savings
            </h2>
            <p className="max-w-lg text-xs sm:text-sm text-muted-foreground">
              Adjust the sliders to match your daily bill count and see your store&apos;s estimated monthly savings.
            </p>
          </div>

          <PharmacyCalculatorWidget />
        </div>
      </section>

      {/* ==================== 6. BEFORE VS AFTER COMPARISON ==================== */}
      <section id="before-after" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-center bg-secondary/40 px-4 py-8 sm:px-10 sm:py-12 border-y border-border/60">
        <div className="mx-auto max-w-4xl w-full">
          <span className="block mb-1 text-center text-[11px] font-bold uppercase tracking-widest text-primary">
            SIDE-BY-SIDE COMPARISON
          </span>
          <h2 className="mb-6 sm:mb-8 text-center font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Manual Counter Hassles vs RxSync Automation
          </h2>

          <InteractiveBeforeAfter />
        </div>
      </section>

      {/* ==================== 7. TEAM ROLES & SECURITY ==================== */}
      <section id="roles" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-center bg-background px-4 py-8 sm:px-10 sm:py-12">
        <div className="mx-auto max-w-6xl w-full">
          <div className="mb-6 sm:mb-8 flex flex-col items-center gap-1.5 text-center">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-primary">
              <ShieldCheck className="h-3.5 w-3.5" />
              SECURITY & PERMISSIONS
            </span>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Role-Based Access for Your Store Staff
            </h2>
            <p className="max-w-lg text-xs sm:text-sm text-muted-foreground">
              Every team member gets their own PIN/login with defined permission boundaries.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Store Owner */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-primary/30 bg-card p-5 shadow-sm transition-all hover:border-primary">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold">
                    <Crown className="h-5 w-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary-foreground bg-primary px-2.5 py-0.5 rounded-full">
                    Full Access
                  </span>
                </div>
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">Store Owner</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground mt-1">
                    Complete control over store setup, pricing, reports, and staff management.
                  </p>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 pt-3 border-t border-border/60 text-[11px] font-medium text-foreground">
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Store & GSTIN Setup</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Full Catalog & Price Control</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Staff & Role Management</li>
              </ul>
            </div>

            {/* Pharmacist */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:border-primary/40">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Syringe className="h-5 w-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-0.5 rounded-md border border-primary/20">
                    Counter Floor
                  </span>
                </div>
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">Pharmacist</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground mt-1">
                    Counter operations including billing, stock entries, and Schedule H registers.
                  </p>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 pt-3 border-t border-border/60 text-[11px] font-medium text-foreground">
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Barcode POS & FEFO</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Purchase & Stock Entry</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Schedule H Rx Logging</li>
              </ul>
            </div>

            {/* Accountant */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:border-primary/40">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300">
                    <Calculator className="h-5 w-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2.5 py-0.5 rounded-md border border-amber-500/20">
                    Reports & GST
                  </span>
                </div>
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">Accountant</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground mt-1">
                    Financial and tax auditing reports without editing medicine items or stock.
                  </p>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 pt-3 border-t border-border/60 text-[11px] font-medium text-foreground">
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> GSTR-1 & 3B Excel Exports</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Supplier Payables Ledger</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> P&L & Collection Audits</li>
              </ul>
            </div>

            {/* Sales Staff */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm transition-all hover:border-primary/40">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-foreground">
                    <UserRound className="h-5 w-5 text-primary" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-secondary px-2.5 py-0.5 rounded-md border border-border">
                    Sales Only
                  </span>
                </div>
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">Sales Staff</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground mt-1">
                    Focused counter billing mode optimized for fast retail checkout.
                  </p>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 pt-3 border-t border-border/60 text-[11px] font-medium text-foreground">
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Fast Counter Checkout</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Customer Search & Udhaar</li>
                <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary font-bold" /> Tax Invoice Printing</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 8. FAQ & TRIAL LAUNCHPAD ==================== */}
      <section id="faq" className="snap-start snap-always scroll-mt-20 sm:scroll-mt-24 w-full min-h-screen flex flex-col justify-between bg-secondary/40 px-4 pt-10 pb-4 sm:px-10 sm:pt-12 border-t border-border/60">
        <div className="mx-auto w-full max-w-4xl flex-1 flex flex-col justify-center gap-6">
          <div className="text-center">
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
              FREQUENTLY ASKED QUESTIONS
            </span>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl mt-1">
              Common Questions Before Switching
            </h2>
          </div>

          <LandingFAQ />

          {/* Clean Launchpad Card */}
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 rounded-3xl border border-primary/20 bg-card px-6 py-6 text-center shadow-md">
            <h3 className="font-heading text-xl font-bold tracking-tight text-foreground">
              Set Up Your Pharmacy in Under 2 Minutes
            </h3>
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium text-muted-foreground">
              <span className="flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-primary font-bold" /> 14 Days Free
              </span>
              <span className="flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-primary font-bold" /> No Credit Card Required
              </span>
              <span className="flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-primary font-bold" /> Excel Stock Import
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Button
                size="lg"
                render={<Link href="/signup" />}
                className="group gap-2 px-8 font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/20 cursor-pointer text-xs"
              >
                <Rocket className="h-4 w-4" />
                Start Free 14-Day Trial
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Button>
              <Button variant="outline" size="lg" render={<Link href="/login" />} className="gap-2 font-medium border-border bg-background text-foreground hover:bg-secondary cursor-pointer text-xs">
                <Lock className="h-4 w-4 text-primary" />
                Sign In
              </Button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-4 flex flex-col items-center gap-2 border-t border-border/60 pt-4 text-xs text-muted-foreground sm:flex-row sm:justify-between sm:px-4">
          <p>© {new Date().getFullYear()} RxSync Pharmacy ERP</p>
          <div className="flex flex-wrap items-center justify-center gap-5 font-medium text-[11px]">
            <Link href="/faq" className="hover:text-foreground">FAQ</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/refund-policy" className="hover:text-foreground">Refund Policy</Link>
          </div>
        </footer>
      </section>
    </div>
  );
}
