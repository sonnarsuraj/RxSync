import Image from "next/image";
import Link from "next/link";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import {
  AlertTriangle,
  ArrowDown,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  History,
  Landmark,
  Lock,
  Mail,
  MessageCircle,
  Mic,
  Pill,
  PlayCircle,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Store,
  Stethoscope,
  TimerReset,
  Truck,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { getLocale } from "next-intl/server";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getLandingCopy } from "@/components/landing/landing-copy";
import { MobileNav } from "@/components/landing/mobile-nav";
import { cn } from "@/lib/utils";

// Home page, built from the Google Stitch "Apothecary Editorial" design
// (stitch_rxsync_pharmacy_saas_landing/). Copy is limited to what RxSync
// actually does — the Stitch draft invented customer counts, savings figures,
// certifications, a medicine database, offline mode and testimonials, none of
// which are shown here.

// ---------------------------------------------------------------------------
// Business settings — edit here.
// ---------------------------------------------------------------------------
/**
 * Paid-plan price. Null until the price is decided — the pricing card then
 * says "Coming soon" instead. Set both (e.g. "₹799", "₹7,999") to show them.
 */
const PRO_PRICE_MONTHLY: string | null = null;
const PRO_PRICE_YEARLY: string | null = null;
const SUPPORT_EMAIL = "support.rxsync@gmail.com";
/** Set to a real number, e.g. "919800000000", to show WhatsApp buttons. */
const WHATSAPP_NUMBER: string | null = null;
/** Real customer quotes only. The section stays hidden while this is empty. */
const TESTIMONIALS: { quote: string; name: string; store: string }[] = [];

const serif = Newsreader({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });

const contactHref = WHATSAPP_NUMBER
  ? `https://wa.me/${WHATSAPP_NUMBER}`
  : `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("RxSync enquiry")}`;

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------
const primaryCta =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] sm:px-7 sm:py-4 sm:font-semibold transition-all hover:brightness-105 active:translate-y-px active:shadow-[0_1px_0_var(--primary-shadow)]";

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("block text-[11px] font-semibold uppercase tracking-[0.12em] text-primary", className)}>
      {children}
    </span>
  );
}

function SectionTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto mb-8 max-w-2xl text-center sm:mb-14">
      <Eyebrow className="mb-2">{eyebrow}</Eyebrow>
      <h2 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[40px]")}>
        {title}
      </h2>
      {sub ? <p className="mt-3 text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function Tick({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <span className="text-sm text-foreground sm:font-medium">{children}</span>
    </li>
  );
}

function Photo({
  src,
  alt,
  height = 382,
  className,
  eager = false,
}: {
  src: string;
  alt: string;
  height?: number;
  className?: string;
  eager?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-lg">
      <Image
        src={src}
        alt={alt}
        width={512}
        height={height}
        sizes="(min-width: 1024px) 560px, 100vw"
        className={cn("w-full object-cover", className)}
        {...(eager ? { fetchPriority: "high" as const, loading: "eager" as const } : {})}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Icons per dictionary entry (text lives in landing-copy.ts, same order)
// ---------------------------------------------------------------------------
const PROBLEM_ICONS = [
  { icon: Pill, tone: "warning" },
  { icon: BookOpen, tone: "neutral" },
  { icon: Calculator, tone: "neutral" },
] as const;
const FEATURE_ICONS = [Zap, Receipt, Smartphone, QrCode, Landmark, TimerReset, Truck, BarChart3];
const SAFETY_ICONS = [RefreshCw, History, ShieldCheck, Lock];
const ROLE_ICONS = [Store, Stethoscope, Landmark, UserRound];
const DEMO_ROWS = [
  { name: "Dolo 650mg Strip", batch: "B204", exp: "11/27", mrp: "₹34.50", qty: "2", disc: "10%", total: "₹62.10" },
  { name: "Augmentin 625 Duo", batch: "K891", exp: "08/27", mrp: "₹201.00", qty: "1", disc: "5%", total: "₹190.95" },
  { name: "Betadine 10% Ointment", batch: "M412", exp: "04/28", mrp: "₹115.00", qty: "1", disc: "0%", total: "₹115.00" },
];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export async function LandingPage() {
  const c = getLandingCopy(await getLocale());
  const NAV = [
    { href: "#features", label: c.nav.features },
    { href: "#how-it-works", label: c.nav.howItWorks },
    { href: "#pricing", label: c.nav.pricing },
    { href: "#faq", label: c.nav.faq },
  ];
  return (
    <div className={cn(sans.className, "min-h-screen bg-background text-foreground antialiased selection:bg-primary/20")}>
      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-border bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-20 sm:px-8">
          <Link href="/" className="flex items-center gap-2" aria-label="RxSync home">
            <Image src="/icon.svg" alt="" width={32} height={32} className="size-8" />
            <span className={cn(serif.className, "text-[22px] font-medium sm:font-semibold tracking-tight text-foreground")}>RxSync</span>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Page sections">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-1.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <div className="flex items-center">
              <LanguageSwitcher compact />
            </div>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-lg px-2.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {c.login}
            </Link>
            <Link
              href="/signup"
              className="hidden items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-[13px] font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] transition-all hover:brightness-105 active:translate-y-px sm:inline-flex"
            >
              {c.startTrial}
            </Link>
            <MobileNav
              nav={NAV}
              contactHref={contactHref}
              whatsappNumber={WHATSAPP_NUMBER}
              labels={{ ...c.menu, login: c.login, startTrial: c.startTrial }}
            />
          </div>
        </div>
      </header>

      <main className="pt-16 pb-24 sm:pt-20 lg:pb-0">
        {/* 1. Hero */}
        <section className="relative overflow-hidden py-8 sm:py-16 lg:py-24">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:24px_24px]"
          />
          <div className="relative mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 sm:px-8 lg:grid-cols-12 lg:gap-6">
            <div className="flex flex-col items-start gap-5 lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full bg-success/10 px-3.5 py-1.5 text-[13px] font-semibold text-success shadow-sm">
                <BadgeCheck className="size-4" aria-hidden />
                {c.hero.chip}
              </span>
              <h1 className={cn(serif.className, "max-w-xl text-[28px] font-medium leading-[1.15] tracking-tight text-foreground sm:text-[44px] lg:text-[56px]")}>
                {c.hero.title}
              </h1>
              <p className="max-w-lg text-[15px] leading-relaxed text-muted-foreground sm:text-lg">
                {c.hero.sub}
              </p>
              <div className="flex w-full flex-col gap-3 pt-1 sm:w-auto sm:flex-row sm:items-center">
                <Link href="/signup" className={primaryCta}>
                  {c.hero.cta}
                </Link>
                <a
                  href="#billing-demo"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-6 py-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted sm:py-4 sm:font-semibold"
                >
                  <PlayCircle className="size-[18px]" aria-hidden />
                  {c.hero.demo}
                </a>
              </div>
              <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-sm text-muted-foreground">
                {c.hero.ticks.map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-primary" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl bg-card shadow-xl">
                <Image
                  src="/landing/hero.jpg"
                  alt={c.hero.photoAlt}
                  width={512}
                  height={382}
                  sizes="(min-width: 1024px) 480px, 100vw"
                  className="h-[280px] w-full object-cover sm:h-[460px]"
                  fetchPriority="high"
                  loading="eager"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-foreground/25 via-transparent to-transparent" />
              </div>
              <div className="absolute top-3 left-3 sm:-top-4 sm:-left-6 flex max-w-[calc(100%-24px)] sm:max-w-[270px] items-center gap-2.5 sm:gap-3 rounded-xl bg-card/95 p-2.5 sm:p-3.5 shadow-xl backdrop-blur-md">
                <span className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-full bg-success/10">
                  <Receipt className="size-4 sm:size-[18px] text-success" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs sm:text-[13px] font-semibold text-foreground">{c.hero.billLine}</p>
                  <p className="flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-success">
                    <Check className="size-3 sm:size-3.5" aria-hidden /> {c.hero.paid}
                  </p>
                </div>
              </div>
              <div className="absolute right-3 bottom-3 sm:-right-4 sm:-bottom-5 flex max-w-[calc(100%-24px)] sm:max-w-none items-center gap-2.5 sm:gap-3 rounded-xl bg-card/95 p-2.5 sm:p-3.5 shadow-xl backdrop-blur-md">
                <span className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-full bg-warning/10">
                  <AlertTriangle className="size-4 sm:size-[18px] text-warning" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs sm:text-[13px] font-semibold text-foreground">{c.hero.expiring}</p>
                  <p className="text-[11px] sm:text-xs font-semibold text-warning">{c.hero.expiringSub}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Stats strip */}
        <section className="bg-muted/60 py-10">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 sm:px-8">
            <p className="text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {c.stats.eyebrow}
            </p>
            <div className="grid grid-cols-2 gap-6 text-center md:grid-cols-4">
              {c.stats.items.map(([n, label]) => (
                <div key={label} className="flex flex-col items-center">
                  <span className={cn(serif.className, "text-[32px] font-medium leading-none text-foreground sm:text-[56px] sm:font-medium sm:font-semibold")}>{n}</span>
                  <span className="mt-2 text-sm text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Problem → solution */}
        <section className="py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.problems.eyebrow} title={c.problems.title} />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {c.problems.items.map((p, i) => (
                <div key={p.before} className="flex flex-col justify-between rounded-2xl bg-card p-7 shadow-sm sm:p-8">
                  <div>
                    <span
                      className={cn(
                        "mb-6 flex size-12 items-center justify-center rounded-xl",
                        PROBLEM_ICONS[i].tone === "warning" ? "bg-warning/10 text-warning" : "bg-muted text-foreground",
                      )}
                    >
                      {(() => { const Icon = PROBLEM_ICONS[i].icon; return <Icon className="size-6" aria-hidden />; })()}
                    </span>
                    <p className="mb-4 text-muted-foreground line-through decoration-muted-foreground/50">{p.before}</p>
                  </div>
                  <p className="flex items-start gap-2.5 pt-2 font-medium text-primary sm:font-semibold">
                    <ArrowDown className="mt-0.5 size-5 shrink-0" aria-hidden />
                    {p.after}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Product showcase */}
        <section id="billing-demo" className="scroll-mt-24 bg-muted/60 py-10 sm:py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 sm:px-8 lg:grid-cols-12 lg:gap-6">
            <div className="overflow-hidden rounded-2xl bg-card p-4 shadow-xl sm:p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between rounded-lg bg-muted/70 p-3">
                <div className="flex items-center gap-2">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-3 rounded-full bg-accent" />
                  ))}
                  <span className="ml-2 text-[11px] font-semibold text-muted-foreground">{c.demo.window}</span>
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  {c.demo.keys.map((k) => (
                    <span key={k} className="rounded bg-card px-2 py-0.5 text-[11px] font-bold text-foreground">
                      {k}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mb-4 flex items-center gap-3 rounded-lg bg-muted/50 p-3">
                <Search className="size-5 text-foreground" aria-hidden />
                <span className="flex-1 text-sm font-medium text-foreground">Dolo 650</span>
                <span className="rounded bg-card px-2 py-1 text-[11px] text-muted-foreground">{c.demo.scanOrType}</span>
              </div>
              {/* Desktop / tablet table view */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="bg-muted/50 text-muted-foreground">
                      {c.demo.head.map((h, i) => (
                        <th key={h} className={cn("py-2.5 font-semibold", i === 0 ? "px-3" : "px-2", i === 6 && "px-3 text-right")}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="text-foreground">
                    {DEMO_ROWS.map((row, i) => (
                      <tr key={row.name} className={i % 2 ? "bg-muted/30" : undefined}>
                        <td className="px-3 py-3 font-semibold">{row.name}</td>
                        <td className="px-2 py-3 font-mono text-xs">{row.batch}</td>
                        <td className="px-2 py-3 font-semibold text-success">{row.exp}</td>
                        <td className="px-2 py-3">{row.mrp}</td>
                        <td className="px-2 py-3 font-bold">{row.qty}</td>
                        <td className="px-2 py-3 text-warning">{row.disc}</td>
                        <td className="px-3 py-3 text-right font-bold">{row.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile stacked POS items card */}
              <div className="flex flex-col gap-2 sm:hidden">
                {DEMO_ROWS.map((item) => (
                  <div key={item.name} className="flex flex-col gap-1.5 rounded-xl bg-muted/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-foreground">{item.name}</span>
                      <span className="text-sm font-bold text-foreground">{item.total}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                        {item.batch}
                      </span>
                      <span className="text-[11px] font-semibold text-success">{c.demo.exp} {item.exp}</span>
                      <span>·</span>
                      <span>{c.demo.mrp} {item.mrp}</span>
                      <span>·</span>
                      <span className="font-medium text-foreground">{c.demo.qty} {item.qty}</span>
                      {item.disc !== "0%" ? (
                        <>
                          <span>·</span>
                          <span className="font-medium text-warning">{item.disc} {c.demo.off}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 rounded-xl bg-muted/50 p-4">
                <div>
                  <span className="block text-xs sm:text-sm text-muted-foreground">{c.demo.grandTotal}</span>
                  <span className={cn(serif.className, "text-xl sm:text-[22px] font-semibold sm:font-bold text-foreground")}>₹368.05</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2 text-xs sm:text-[13px] font-semibold">
                  <span className="rounded-lg bg-card px-2.5 sm:px-3.5 py-2 text-center text-foreground">{c.demo.pay[0]}</span>
                  <span className="rounded-lg bg-primary px-2.5 sm:px-3.5 py-2 text-center text-primary-foreground shadow-sm">{c.demo.pay[1]}</span>
                  <span className="rounded-lg bg-card px-2.5 sm:px-3.5 py-2 text-center text-foreground">{c.demo.pay[2]}</span>
                  <span className="rounded-lg bg-warning/10 px-2.5 sm:px-3.5 py-2 text-center text-warning">{c.demo.pay[3]}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start gap-4 lg:col-span-5">
              <Eyebrow>{c.demo.eyebrow}</Eyebrow>
              <h2 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[40px]")}>
                {c.demo.title}
              </h2>
              <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                {c.demo.text}
              </p>
              <ul className="flex flex-col gap-3 py-2">
                {c.demo.ticks.map((t) => (
                  <Tick key={t}>{t}</Tick>
                ))}
              </ul>
              <Link href="/signup" className={cn(primaryCta, "px-6 py-3.5")}>
                {c.demo.cta}
              </Link>
            </div>
          </div>
        </section>

        {/* 5. Features grid */}
        <section id="features" className="scroll-mt-24 py-10 sm:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.features.eyebrow} title={c.features.title} />
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
              {c.features.items.map((f, i) => (
                <div key={f.title} className="flex flex-col rounded-xl bg-card p-4 sm:p-6 shadow-sm transition-all hover:-translate-y-1 hover:shadow-md">
                  <span className="mb-3 sm:mb-4 flex size-9 sm:size-10 items-center justify-center rounded-lg bg-muted text-primary">
                    {(() => { const Icon = FEATURE_ICONS[i]; return <Icon className="size-5 sm:size-[22px]" aria-hidden />; })()}
                  </span>
                  <h3 className={cn(serif.className, "mb-1.5 sm:mb-2 text-base sm:text-lg font-medium sm:font-semibold text-foreground leading-snug")}>{f.title}</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Feature spotlights */}
        <section className="bg-muted/60 py-10 sm:py-16">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-10 px-4 sm:px-8 lg:gap-24">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-6">
              <div className="flex flex-col items-start gap-3">
                <Eyebrow>{c.spotlights[0].eyebrow}</Eyebrow>
                <h3 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[40px]")}>
                  {c.spotlights[0].title}
                </h3>
                <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                  {c.spotlights[0].text}
                </p>
                <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-primary">
                  <QrCode className="size-[18px]" aria-hidden /> {c.spotlights[0].note}
                </p>
              </div>
              <Photo src="/landing/whatsapp-share.jpg" alt={c.spotlights[0].alt} className="h-[220px] sm:h-[320px] lg:h-[380px]" />
            </div>

            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-6">
              <div className="order-2 lg:order-1">
                <Photo src="/landing/expiry-shelf.jpg" alt={c.spotlights[1].alt} className="h-[220px] sm:h-[320px] lg:h-[380px]" />
              </div>
              <div className="order-1 flex flex-col items-start gap-3 lg:order-2">
                <Eyebrow>{c.spotlights[1].eyebrow}</Eyebrow>
                <h3 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[40px]")}>
                  {c.spotlights[1].title}
                </h3>
                <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                  {c.spotlights[1].text}
                </p>
                <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-primary">
                  <TimerReset className="size-[18px]" aria-hidden /> {c.spotlights[1].note}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2 lg:gap-6">
              <div className="flex flex-col items-start gap-3">
                <Eyebrow>{c.spotlights[2].eyebrow}</Eyebrow>
                <h3 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[40px]")}>
                  {c.spotlights[2].title}
                </h3>
                <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                  {c.spotlights[2].text}
                </p>
                <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-primary">
                  <Mail className="size-[18px]" aria-hidden /> {c.spotlights[2].note}
                </p>
              </div>
              <Photo src="/landing/profit-chai.jpg" alt={c.spotlights[2].alt} className="h-[220px] sm:h-[320px] lg:h-[380px]" />
            </div>
          </div>
        </section>

        {/* 7. Safe for real money */}
        <section className="py-8 sm:py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <div className="rounded-3xl bg-[#2f4937] p-7 text-white shadow-xl sm:p-14">
              <div className="mb-10 max-w-2xl sm:mb-12">
                <Eyebrow className="mb-2 text-[#beebc6]">{c.safety.eyebrow}</Eyebrow>
                <h2 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] sm:text-[40px]")}>
                  {c.safety.title}
                </h2>
                <p className="mt-3 text-white/80">{c.safety.sub}</p>
              </div>
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
                {c.safety.items.map((s, i) => (
                  <div key={s.title} className="flex items-start gap-4">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
                      {(() => { const Icon = SAFETY_ICONS[i]; return <Icon className="size-6 text-[#beebc6]" aria-hidden />; })()}
                    </span>
                    <div>
                      <h3 className={cn(serif.className, "mb-1 text-xl font-medium")}>{s.title}</h3>
                      <p className="text-sm leading-relaxed text-white/80">{s.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 8. Team roles */}
        <section className="py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.roles.eyebrow} title={c.roles.title} />
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
              {c.roles.items.map((r, i) => (
                <div key={r.title} className="flex flex-col justify-between rounded-xl bg-card p-4 sm:p-6 shadow-sm">
                  <div>
                    <div className="mb-3 sm:mb-4 flex items-center justify-between">
                      {(() => { const Icon = ROLE_ICONS[i]; return <Icon className="size-5 sm:size-6 text-foreground" aria-hidden />; })()}
                      <span className="rounded bg-muted px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-foreground">{r.badge}</span>
                    </div>
                    <h3 className={cn(serif.className, "mb-1.5 sm:mb-2 text-base sm:text-lg font-medium sm:font-semibold text-foreground")}>{r.title}</h3>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{r.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 9. Assistant */}
        <section className="bg-muted/60 py-10 sm:py-20">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 sm:px-8 lg:grid-cols-2 lg:gap-6">
            <div className="flex flex-col items-start gap-3">
              <Eyebrow>{c.assistant.eyebrow}</Eyebrow>
              <h2 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] text-foreground sm:text-[40px]")}>
                {c.assistant.title}
              </h2>
              <p className="text-[15px] leading-relaxed text-muted-foreground sm:text-base">
                {c.assistant.text}
              </p>
              <ul className="flex flex-col gap-3 py-2">
                {c.assistant.ticks.map((t) => (
                  <Tick key={t}>{t}</Tick>
                ))}
              </ul>
            </div>
            <div className="flex justify-center">
              <div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-xl">
                <div className="mb-4 flex items-center justify-between rounded-xl bg-muted/60 p-3">
                  <div className="flex items-center gap-2">
                    <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <MessageCircle className="size-4" aria-hidden />
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-foreground">{c.assistant.name}</p>
                      <p className="text-[11px] font-semibold text-success">● EN / हिं / मरा</p>
                    </div>
                  </div>
                  <Mic className="size-5 text-foreground" aria-hidden />
                </div>
                <div className="flex flex-col gap-3.5 text-[13px]">
                  <div className="flex max-w-[85%] items-center gap-2 self-end rounded-2xl rounded-tr-sm bg-accent p-3 text-foreground">
                    <span>रमेश का उधार कितना बाकी है?</span>
                    <Mic className="size-3.5 text-primary" aria-hidden />
                  </div>
                  <div className="max-w-[90%] self-start rounded-2xl rounded-tl-sm bg-muted p-3.5 text-foreground shadow-sm">
                    <p className="mb-1 font-semibold">रमेश पाटील</p>
                    <p className="text-sm font-bold text-warning">₹4,260 बाकी हैं</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">पिछला भुगतान: 2 अक्टूबर (₹1,000 UPI)</p>
                    <span className="mt-2.5 inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm">
                      <Send className="size-3" aria-hidden /> {c.assistant.share}
                    </span>
                  </div>
                  <div className="flex max-w-[85%] items-center gap-2 self-end rounded-2xl rounded-tr-sm bg-accent p-3 text-foreground">
                    <span>आजचा गल्ला किती झाला?</span>
                    <Mic className="size-3.5 text-primary" aria-hidden />
                  </div>
                  <div className="max-w-[90%] self-start rounded-2xl rounded-tl-sm bg-muted p-3.5 text-foreground shadow-sm">
                    <p className="mb-1 font-semibold">
                      आजची एकूण विक्री: <span className="font-bold text-success">₹38,450</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{c.assistant.cashUpi}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 10. How it works */}
        <section id="how-it-works" className="scroll-mt-24 py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.steps.eyebrow} title={c.steps.title} />
            <ol className="grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-8">
              {c.steps.items.map((s, i) => (
                <li key={s.title} className="flex flex-col items-center rounded-2xl bg-card p-8 text-center shadow-sm">
                  <span className={cn(serif.className, "mb-5 flex size-14 items-center justify-center rounded-full bg-muted text-[22px] font-semibold sm:font-bold text-foreground")}>
                    {i + 1}
                  </span>
                  <h3 className={cn(serif.className, "mb-2 text-xl font-medium sm:font-semibold text-foreground")}>{s.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-12 text-center">
              <Link href="/signup" className={cn(primaryCta, "px-8")}>
                {c.steps.cta}
              </Link>
            </div>
          </div>
        </section>

        {/* 11. Testimonials — only real quotes (TESTIMONIALS above) */}
        {TESTIMONIALS.length > 0 ? (
          <section className="bg-muted/60 py-10 sm:py-20">
            <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
              <SectionTitle eyebrow="From our stores" title="What chemists say" />
              <div className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
                {TESTIMONIALS.map((t) => (
                  <figure key={t.name} className="flex w-[85%] shrink-0 snap-center flex-col justify-between rounded-2xl bg-card p-8 shadow-sm md:w-auto">
                    <blockquote className="mb-6 italic leading-relaxed text-foreground">&ldquo;{t.quote}&rdquo;</blockquote>
                    <figcaption>
                      <p className="text-[13px] font-bold text-foreground">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.store}</p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* 12. Before vs after */}
        <section className="py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.compare.eyebrow} title={c.compare.title} />
            {/* Desktop comparison cards */}
            <div className="mx-auto hidden max-w-4xl grid-cols-1 gap-6 md:grid md:grid-cols-2">
              <div className="rounded-2xl bg-muted/60 p-7 sm:p-8">
                <h3 className={cn(serif.className, "mb-6 flex items-center gap-2 text-xl text-foreground")}>
                  <span className="size-3 rounded-full bg-destructive" /> {c.compare.oldWay}
                </h3>
                <ul className="flex flex-col gap-4 text-sm text-muted-foreground">
                  {c.compare.rows.map(([before]) => (
                    <li key={before} className="flex items-start gap-3">
                      <X className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden /> {before}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl bg-card p-7 shadow-md sm:p-8">
                <h3 className={cn(serif.className, "mb-6 flex items-center gap-2 text-xl text-primary")}>
                  <span className="size-3 rounded-full bg-primary" /> {c.compare.withRx}
                </h3>
                <ul className="flex flex-col gap-4 text-sm font-medium text-foreground">
                  {c.compare.rows.map(([, after]) => (
                    <li key={after} className="flex items-start gap-3">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {after}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Mobile side-by-side contrast card */}
            <div className="mx-auto overflow-hidden rounded-2xl border border-border bg-card shadow-sm md:hidden">
              <div className="grid grid-cols-2 border-b border-border bg-muted/70 p-3 text-xs font-bold">
                <div className="flex items-center gap-1.5 text-destructive">
                  <span className="size-2 rounded-full bg-destructive" />
                  <span>{c.compare.oldShort}</span>
                </div>
                <div className="flex items-center gap-1.5 text-primary">
                  <span className="size-2 rounded-full bg-primary" />
                  <span>{c.compare.withRx}</span>
                </div>
              </div>
              <div className="divide-y divide-border text-xs">
                {c.compare.rows.map(([before, after], idx) => (
                  <div key={before} className={cn("grid grid-cols-2 gap-2.5 p-3", idx % 2 === 1 ? "bg-muted/20" : "")}>
                    <div className="flex items-start gap-1.5 text-muted-foreground">
                      <X className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden />
                      <span className="leading-snug">{before}</span>
                    </div>
                    <div className="flex items-start gap-1.5 font-medium text-foreground">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                      <span className="leading-snug">{after}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 13. Pricing */}
        <section id="pricing" className="scroll-mt-24 bg-muted/60 py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.pricing.eyebrow} title={c.pricing.title} sub={c.pricing.sub} />
            <div className="mx-auto grid max-w-4xl grid-cols-1 items-stretch gap-8 md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl bg-card p-8 shadow-sm sm:p-10">
                <div>
                  <h3 className={cn(serif.className, "mb-1 text-[22px] font-medium sm:font-semibold text-foreground")}>{c.pricing.trial.title}</h3>
                  <p className="mb-6 text-sm text-muted-foreground">{c.pricing.trial.sub}</p>
                  <p className="mb-6">
                    <span className={cn(serif.className, "text-[36px] font-medium sm:font-semibold text-foreground sm:text-[56px] sm:font-semibold sm:font-bold")}>₹0</span>
                    <span className="text-sm text-muted-foreground">{c.pricing.trial.per}</span>
                  </p>
                  <ul className="mb-8 flex flex-col gap-3 text-sm text-muted-foreground">
                    {c.pricing.trial.items.map((t) => (
                      <li key={t} className="flex items-center gap-2">
                        <Check className="size-4 text-primary" aria-hidden /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href="/signup" className="w-full rounded-xl bg-muted py-3.5 text-center text-sm font-semibold text-foreground transition-colors hover:bg-accent">
                  {c.pricing.trial.cta}
                </Link>
              </div>
              <div className="relative flex flex-col justify-between rounded-2xl bg-card p-8 shadow-xl ring-1 ring-primary/20 sm:p-10">
                {PRO_PRICE_MONTHLY ? (
                  <div>
                    <h3 className={cn(serif.className, "mb-1 text-[22px] font-medium sm:font-semibold text-foreground")}>{c.pricing.pro.title}</h3>
                    <p className="mb-6 text-sm text-muted-foreground">{c.pricing.pro.sub}</p>
                    <p className="mb-6">
                      <span className={cn(serif.className, "text-[36px] font-medium sm:font-semibold text-foreground sm:text-[56px] sm:font-semibold sm:font-bold")}>{PRO_PRICE_MONTHLY}</span>
                      <span className="text-sm text-muted-foreground">{c.pricing.pro.perMonth}</span>
                      {PRO_PRICE_YEARLY ? (
                        <span className="mt-1 block text-xs font-semibold text-primary">{c.pricing.pro.orYear.replace("{price}", PRO_PRICE_YEARLY)}</span>
                      ) : null}
                    </p>
                    <ul className="mb-8 flex flex-col gap-3 text-sm text-foreground">
                      {c.pricing.pro.items.map((t) => (
                        <li key={t} className="flex items-center gap-2">
                          <Check className="size-4 text-primary" aria-hidden /> {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  // No price decided yet: say so plainly, and only promise what the
                  // app already does (no card at signup, trial-ending reminder
                  // emails, records kept when the trial ends).
                  <div>
                    <h3 className={cn(serif.className, "mb-1 text-[22px] font-medium sm:font-semibold text-foreground")}>{c.pricing.soon.title}</h3>
                    <p className="mb-6 text-sm text-muted-foreground">{c.pricing.soon.sub}</p>
                    <p className="mb-6 mt-9">
                      <span className={cn(serif.className, "text-[30px] font-medium sm:font-semibold leading-none text-foreground sm:text-[48px] sm:font-semibold sm:font-bold")}>{c.pricing.soon.headline}</span>
                    </p>
                    <ul className="mb-8 flex flex-col gap-3 text-sm text-foreground">
                      {c.pricing.soon.items.map((t) => (
                        <li key={t} className="flex items-center gap-2">
                          <Check className="size-4 text-primary" aria-hidden /> {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(PRO_PRICE_MONTHLY ? "RxSync Pro" : "RxSync pricing")}`}
                  className={cn(primaryCta, "w-full py-3.5")}
                >
                  {PRO_PRICE_MONTHLY ? c.pricing.pro.cta : c.pricing.soon.cta}
                </a>
              </div>
            </div>
            <p className="mt-8 text-center text-sm text-muted-foreground">
              {c.pricing.questions}{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>
            </p>
          </div>
        </section>

        {/* 14. FAQ */}
        <section id="faq" className="scroll-mt-24 py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.faq.eyebrow} title={c.faq.title} />
            <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-4 md:grid-cols-2 md:gap-6">
              {c.faq.items.map((item) => (
                <details key={item.q} name="landing-faq" className="group rounded-xl bg-card p-5 shadow-sm sm:p-6">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
                    <h3 className={cn(serif.className, "text-lg font-medium sm:font-semibold text-foreground")}>{item.q}</h3>
                    <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
            <p className="mt-8 text-center text-sm text-muted-foreground">
              {c.faq.morePre} <Link href="/faq" className="font-semibold text-primary underline">{c.faq.moreLink}</Link>.
            </p>
          </div>
        </section>

        {/* 15. Final CTA */}
        <section className="py-8 sm:py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#3a5a42] to-[#2f4937] p-7 text-white shadow-2xl sm:p-12">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-6">
                <div className="flex flex-col items-start gap-3 lg:col-span-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-[#beebc6]">
                    <span className="size-2 rounded-full bg-[#beebc6]" /> {c.final.chip}
                  </span>
                  <h2 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight sm:text-[28px] sm:text-[40px]")}>
                    {c.final.title}
                  </h2>
                  <p className="max-w-lg text-white/80">
                    {c.final.text}
                  </p>
                  <div className="flex w-full flex-col gap-3 pt-3 sm:w-auto sm:flex-row sm:items-center">
                    <Link
                      href="/signup"
                      className="inline-flex items-center justify-center rounded-xl bg-card px-6 py-3 text-sm font-medium text-foreground shadow-lg sm:px-7 sm:py-4 sm:font-semibold transition-colors hover:bg-muted"
                    >
                      {c.final.cta}
                    </Link>
                    <a href={contactHref} className="inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-medium text-white sm:py-4 sm:font-semibold transition-colors hover:bg-white/10">
                      {WHATSAPP_NUMBER ? <MessageCircle className="size-[18px]" aria-hidden /> : <Mail className="size-[18px]" aria-hidden />}
                      {WHATSAPP_NUMBER ? c.final.whatsapp : c.final.email}
                    </a>
                  </div>
                </div>
                <div className="lg:col-span-5">
                  <Photo
                    src="/landing/pharmacist-couple.jpg"
                    height={286}
                    alt={c.final.photoAlt}
                    className="h-[240px] sm:h-[320px]"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background pb-32 lg:pb-8">
        <div className="mx-auto max-w-7xl px-4 pt-10 pb-6 sm:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-12 lg:gap-6">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <div className="flex items-center gap-2">
                <Image src="/icon.svg" alt="" width={32} height={32} className="size-8" />
                <span className={cn(serif.className, "text-[22px] font-medium sm:font-semibold text-foreground")}>RxSync</span>
              </div>
              <p className="max-w-sm text-sm text-muted-foreground">
                {c.footer.tagline}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 lg:col-span-2">
              <h4 className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-foreground">{c.footer.product}</h4>
              {NAV.map((item) => (
                <a key={item.href} href={item.href} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                  {item.label}
                </a>
              ))}
            </div>
            <div className="flex flex-col gap-2.5 lg:col-span-2">
              <h4 className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-foreground">{c.footer.helpLegal}</h4>
              <Link href="/terms" className="text-sm text-muted-foreground transition-colors hover:text-foreground">{c.footer.terms}</Link>
              <Link href="/privacy" className="text-sm text-muted-foreground transition-colors hover:text-foreground">{c.footer.privacy}</Link>
              <Link href="/faq" className="text-sm text-muted-foreground transition-colors hover:text-foreground">{c.footer.helpFaq}</Link>
            </div>
            <div className="flex flex-col gap-2.5 lg:col-span-3">
              <h4 className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-foreground">{c.footer.contact}</h4>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="text-sm text-foreground hover:underline">{SUPPORT_EMAIL}</a>
              {WHATSAPP_NUMBER ? (
                <a href={`https://wa.me/${WHATSAPP_NUMBER}`} className="text-sm text-foreground hover:underline">{c.footer.whatsappUs}</a>
              ) : null}
              <Link href="/login" className="text-sm text-muted-foreground transition-colors hover:text-foreground">{c.login}</Link>
            </div>
          </div>
          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border pt-5 text-center sm:flex-row sm:text-left">
            <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} {c.footer.copyright}</p>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <span className="h-1.5 w-2.5 rounded-sm bg-[#ff9933]" />
              <span className="h-1.5 w-2.5 rounded-sm border border-border bg-white" />
              <span className="h-1.5 w-2.5 rounded-sm bg-[#138808]" />
              <span className="ml-1">{c.footer.made}</span>
            </p>
          </div>
        </div>
      </footer>

      {/* Mobile: sticky trial button (from the Stitch mobile design) */}
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2 px-4 py-2.5">
          <a
            href={contactHref}
            aria-label={WHATSAPP_NUMBER ? c.menu.whatsapp : c.menu.support}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-foreground"
          >
            {WHATSAPP_NUMBER ? <MessageCircle className="size-6" aria-hidden /> : <Mail className="size-6" aria-hidden />}
          </a>
          <Link
            href="/signup"
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-sm font-medium sm:h-12 sm:font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] active:translate-y-px"
          >
            <BadgeCheck className="size-5" aria-hidden />
            {c.pricing.trial.cta}
          </Link>
        </div>
      </div>
    </div>
  );
}
