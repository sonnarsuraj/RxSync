import Image from "next/image";
import { buildWhatsAppShareUrl, SUPPORT_WHATSAPP_NUMBER } from "@/lib/whatsapp";
import { WhatsAppIcon } from "@/components/support-whatsapp";
import Link from "next/link";
import localFont from "next/font/local";
import {
  AlertTriangle,
  ArrowDown,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Calculator,
  Check,
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  ChevronDown,
  History,
  Landmark,
  Lock,
  Mail,
  MessageCircle,
  Mic,
  MonitorDown,
  Pill,
  PlayCircle,
  QrCode,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Store,
  Stethoscope,
  TimerReset,
  Truck,
  UserRound,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { DesktopSmartScreenHelp } from "@/components/desktop-smartscreen-help";
import { getLandingCopy } from "@/components/landing/landing-copy";
import { InteractiveShowcase } from "@/components/landing/interactive-showcase";
import { LandingJsonLd } from "@/components/landing/landing-jsonld";
import { LandingHeader } from "@/components/landing/landing-header";
import { BrandLogo } from "@/components/brand-logo";
import { getDesktopInstaller } from "@/lib/desktop-release";
import { cn } from "@/lib/utils";

// Home page, built from the Google Stitch "Apothecary Editorial" design
// (stitch_rxsync_pharmacy_saas_landing/). Copy is limited to what RxSync
// actually does — the Stitch draft invented customer counts, savings figures,
// certifications, a medicine database, offline mode and testimonials, none of
// which are shown here. (Since 2026-12 the Windows app really does offline counter
// billing; its section shows only when an installer is published.)

// ---------------------------------------------------------------------------
// Business settings — edit here.
// ---------------------------------------------------------------------------
const SUPPORT_EMAIL = "support.rxsync@gmail.com";
/** Set to a real number, e.g. "919800000000", to show WhatsApp buttons. */
const WHATSAPP_NUMBER: string | null = `91${SUPPORT_WHATSAPP_NUMBER}`;
/** Real customer quotes only. The section stays hidden while this is empty. */
const TESTIMONIALS: { quote: string; name: string; store: string }[] = [];

const serif = localFont({ src: "../../fonts/Newsreader-latin-wght.woff2", weight: "200 800", display: "swap" });
const sans = localFont({ src: "../../fonts/PlusJakartaSans-latin-wght.woff2", weight: "200 800", display: "swap" });

/** A wa.me chat link with the visitor's message pre-filled (no WhatsApp API involved). */
const waLink = (message: string) => buildWhatsAppShareUrl(SUPPORT_WHATSAPP_NUMBER, message);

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

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export async function LandingPage() {
  const locale = await getLocale();
  const c = getLandingCopy(locale);
  // Windows app: links appear only once an installer is published on GitHub Releases.
  const installer = await getDesktopInstaller();
  const tDesktop = await getTranslations("Desktop");
  // Where the single "contact" buttons go: WhatsApp when a number is set, otherwise e-mail.
  const contactHref = WHATSAPP_NUMBER
    ? waLink(c.wa.msgGeneral)
    : `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("RxSync enquiry")}`;
  const NAV = [
    { href: "#features", label: c.nav.features },
    { href: "#how-it-works", label: c.nav.howItWorks },
    ...(installer ? [{ href: "#windows-app", label: c.nav.windowsApp }] : []),
    { href: "#pricing", label: c.nav.pricing },
    { href: "#faq", label: c.nav.faq },
  ];
  return (
    <div className={cn(sans.className, "min-h-dvh bg-background text-foreground antialiased selection:bg-primary/20")}>
      <LandingJsonLd locale={locale} />
      <LandingHeader
        nav={NAV}
        contactHref={contactHref}
        whatsappNumber={WHATSAPP_NUMBER}
        labels={{
          login: c.login,
          startTrial: c.startTrial,
          menu: c.menu,
        }}
      />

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
              <p className="max-w-lg text-sm text-muted-foreground">{c.hero.priceLine}</p>
              {installer ? (
                <a
                  href="#windows-app"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline"
                >
                  <MonitorDown className="size-4 shrink-0" aria-hidden />
                  {c.desktop.heroLink}
                </a>
              ) : null}
              <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-sm text-muted-foreground">
                {c.hero.ticks.map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <Check className="size-4 text-primary" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
              {WHATSAPP_NUMBER ? (
                <a
                  href={waLink(c.wa.msgDemo)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#128C7E] underline-offset-2 hover:underline"
                >
                  <WhatsAppIcon className="size-4 shrink-0" />
                  <span>{c.wa.talk}</span>
                </a>
              ) : null}
            </div>

            <div className="relative lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl bg-card shadow-xl ring-1 ring-border/80">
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
                <div className="absolute inset-0 bg-gradient-to-t from-foreground/35 via-transparent to-transparent" />
                
                {/* Live counter status badge */}
                <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-card/90 px-3 py-1 text-[11px] font-semibold text-foreground shadow-sm backdrop-blur-md">
                  <span className="size-2 rounded-full bg-success animate-pulse" />
                  <span>{c.extra.liveCounter}</span>
                </div>
              </div>
              <div className="absolute top-3 left-3 sm:-top-4 sm:-left-6 flex max-w-[calc(100%-24px)] sm:max-w-[270px] items-center gap-2.5 sm:gap-3 rounded-xl bg-card/95 p-2.5 sm:p-3.5 shadow-xl backdrop-blur-md border border-border/70">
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
              <div className="absolute right-3 bottom-3 sm:-right-4 sm:-bottom-5 flex max-w-[calc(100%-24px)] sm:max-w-none items-center gap-2.5 sm:gap-3 rounded-xl bg-card/95 p-2.5 sm:p-3.5 shadow-xl backdrop-blur-md border border-border/70">
                <span className="flex size-7 sm:size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-400/15">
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
                <div key={p.before} className="flex flex-col justify-between rounded-2xl border border-border/70 bg-card p-7 shadow-sm transition-all hover:border-border hover:shadow-md sm:p-8">
                  <div>
                    <div className="mb-5 flex items-center justify-between">
                      <span
                        className={cn(
                          "flex size-11 items-center justify-center rounded-xl",
                          PROBLEM_ICONS[i].tone === "warning" ? "bg-amber-100 dark:bg-amber-400/15 text-warning" : "bg-muted text-foreground",
                        )}
                      >
                        {(() => { const Icon = PROBLEM_ICONS[i].icon; return <Icon className="size-5" aria-hidden />; })()}
                      </span>
                      <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-destructive">
                        {c.extra.oldTag}
                      </span>
                    </div>
                    <p className="mb-4 text-sm leading-relaxed text-muted-foreground line-through decoration-destructive/40">{p.before}</p>
                  </div>
                  <div className="border-t border-border/50 pt-4">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-primary">
                      {c.extra.newTag}
                    </span>
                    <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
                      <ArrowDown className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      {p.after}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Product showcase (Interactive Multi-tab) */}
        <section id="billing-demo" className="scroll-mt-24 border-y border-border/50 bg-muted/60 py-10 sm:py-20">
          <InteractiveShowcase
            copy={c.demo}
            extra={c.extra}
            primaryCtaClass={primaryCta}
            serifClass={serif.className}
          />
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
            <div className="rounded-3xl bg-[#064e3b] p-7 text-white shadow-xl sm:p-14 relative overflow-hidden">
              <div className="mb-10 max-w-2xl sm:mb-12">
                <Eyebrow className="mb-3 text-[#beebc6]">{c.safety.eyebrow}</Eyebrow>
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
            <p className="mt-6 text-center text-xs font-medium text-muted-foreground sm:text-sm">{c.roles.note}</p>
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
                      <p className="text-[11px] font-semibold text-success flex items-center gap-1.5">
                        <span className="size-1.5 rounded-full bg-success animate-pulse" />
                        <span>{c.extra.voice}</span>
                      </p>
                    </div>
                  </div>
                  {/* Subtle 4-bar equalizer wave */}
                  <div className="flex items-end gap-0.5 h-4 px-2" aria-hidden>
                    <span className="w-1 h-2 bg-primary/70 rounded-full animate-pulse" />
                    <span className="w-1 h-3.5 bg-primary rounded-full animate-pulse [animation-delay:150ms]" />
                    <span className="w-1 h-4 bg-primary/90 rounded-full animate-pulse [animation-delay:300ms]" />
                    <span className="w-1 h-2.5 bg-primary/60 rounded-full animate-pulse [animation-delay:200ms]" />
                  </div>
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

        {/* 10a. Windows app (only when an installer is published) */}
        {installer ? (
          <section id="windows-app" className="scroll-mt-24 py-10 sm:py-20">
            <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
              <div className="grid grid-cols-1 items-center gap-8 overflow-hidden rounded-3xl border border-border/70 bg-card p-6 shadow-sm sm:p-10 lg:grid-cols-12 lg:gap-12">
                <div className="lg:col-span-7">
                  <Eyebrow className="mb-2">{c.desktop.eyebrow}</Eyebrow>
                  <h2 className={cn(serif.className, "text-[24px] font-medium leading-tight tracking-tight text-foreground sm:text-[36px]")}>
                    {c.desktop.title}
                  </h2>
                  <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground">{c.desktop.text}</p>
                  <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {c.desktop.points.map((p) => (
                      <Tick key={p}>{p}</Tick>
                    ))}
                  </ul>
                  <div className="mt-8 flex flex-col items-start gap-2">
                    <a href="/download/windows" className={cn(primaryCta, "px-8")}>
                      <MonitorDown className="size-[18px]" aria-hidden />
                      {c.desktop.cta}
                    </a>
                    <span className="text-xs text-muted-foreground">
                      {c.desktop.meta.replace("{size}", String(installer.sizeMb)).replace("{version}", installer.version)}
                    </span>
                  </div>
                  <DesktopSmartScreenHelp
                    className="mt-5 max-w-xl"
                    labels={{ title: tDesktop("ssTitle"), text: tDesktop("ssText"), moreInfo: tDesktop("ssMoreInfo"), runAnyway: tDesktop("ssRunAnyway") }}
                  />
                  <p className="mt-4 max-w-xl text-xs leading-relaxed text-muted-foreground">{c.desktop.note}</p>
                </div>
                {/* A small picture of the counter: offline, then back online */}
                <div aria-hidden className="lg:col-span-5">
                  <div className="rounded-2xl border border-border bg-muted/60 p-3 shadow-inner">
                    <div className="flex items-center gap-1.5 pb-3">
                      <span className="size-2.5 rounded-full bg-border" />
                      <span className="size-2.5 rounded-full bg-border" />
                      <span className="size-2.5 rounded-full bg-border" />
                      <span className="ml-2 text-[11px] font-semibold text-muted-foreground">RxSync</span>
                    </div>
                    <div className="space-y-2 rounded-xl bg-card p-4 shadow-sm">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-2.5 py-1 text-[11px] font-semibold text-foreground">
                        <WifiOff className="size-3.5 text-warning" />
                        {c.desktop.offline}
                      </span>
                      {[70, 55, 85].map((w) => (
                        <div key={w} className="flex items-center justify-between gap-3">
                          <span className="h-2.5 rounded-full bg-muted" style={{ width: `${w}%` }} />
                          <span className="h-2.5 w-10 rounded-full bg-primary/25" />
                        </div>
                      ))}
                      <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success">
                        <CheckCircle2 className="size-3.5" />
                        {c.desktop.backOnline}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* 10b. Switching from other software */}
        <section id="switching" className="scroll-mt-24 border-y border-border/70 bg-muted/60 py-10 sm:py-20">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <SectionTitle eyebrow={c.switching.eyebrow} title={c.switching.title} sub={c.switching.sub} />
            <div className="relative">
              {/* A dashed line links the three steps on wider screens */}
              <div aria-hidden className="absolute left-[17%] right-[17%] top-[2.6rem] hidden border-t-2 border-dashed border-primary/30 md:block" />
              <ol className="relative grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
                {c.switching.items.map((step, i) => {
                  const Icon = [FileSpreadsheet, UploadCloud, CheckCircle2][i] ?? CheckCircle2;
                  return (
                    <li key={step.title} className="flex gap-4 rounded-2xl border border-border/70 bg-card p-5 shadow-sm md:flex-col md:items-center md:p-7 md:text-center">
                      <span className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary ring-4 ring-card md:size-14">
                        <Icon className="size-6" aria-hidden />
                        <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                          {i + 1}
                        </span>
                      </span>
                      <div>
                        <h3 className={cn(serif.className, "mb-1.5 text-lg font-medium sm:font-semibold text-foreground")}>{step.title}</h3>
                        <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="mx-auto mt-8 max-w-3xl rounded-2xl border border-border/70 bg-card p-5 shadow-sm sm:mt-10 sm:p-6">
              <p className="mb-3 text-center text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{c.switching.bringsTitle}</p>
              <ul className="flex flex-wrap justify-center gap-2">
                {c.switching.brings.map((item) => (
                  <li key={item} className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1.5 text-[13px] font-medium text-success">
                    <Check className="size-3.5" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-4 flex items-start justify-center gap-2 text-center text-xs text-muted-foreground sm:text-sm">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{c.switching.reassure}</span>
              </p>
            </div>

            <div className="mt-8 flex flex-col items-center gap-3 text-center sm:mt-10">
              <p className="text-sm text-muted-foreground">{c.switching.note}</p>
              <Link href="/marg-alternative" className="text-sm font-medium text-primary underline underline-offset-2">
                {c.switching.guide}
              </Link>
              <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row sm:gap-5">
                <Link href="/signup" className={primaryCta}>
                  {c.switching.cta}
                </Link>
                {WHATSAPP_NUMBER ? (
                  <a
                    href={waLink(c.switching.msg)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#128C7E] underline-offset-2 hover:underline"
                  >
                    <WhatsAppIcon className="size-4 shrink-0" />
                    <span>{c.switching.help}</span>
                  </a>
                ) : null}
              </div>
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

            <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-5 md:grid-cols-3">
              {/* Free trial */}
              <div className="flex flex-col justify-between rounded-2xl border border-border/70 bg-card p-7 sm:p-8">
                <div>
                  <h3 className={cn(serif.className, "mb-1 text-[22px] font-medium sm:font-semibold text-foreground")}>{c.pricing.trial.title}</h3>
                  <p className="mb-5 text-sm text-muted-foreground">{c.pricing.trial.sub}</p>
                  <p className="mb-5">
                    <span className={cn(serif.className, "text-[36px] font-medium text-foreground sm:text-[44px] sm:font-semibold")}>₹0</span>
                    <span className="text-sm text-muted-foreground">{c.pricing.trial.per}</span>
                  </p>
                  <ul className="mb-7 flex flex-col gap-2.5 text-sm text-muted-foreground">
                    {c.pricing.trial.items.map((t) => (
                      <li key={t} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
                <Link href="/signup" className={cn(primaryCta, "w-full py-3.5")}>
                  {c.pricing.trial.cta}
                </Link>
              </div>

              {/* Paid packages */}
              {([
                { plan: c.pricing.plans.sixMonth, subject: "RxSync 6-month plan", better: false },
                { plan: c.pricing.plans.yearly, subject: "RxSync 12-month plan", better: true },
              ] as const).map(({ plan, subject, better }) => (
                <div
                  key={subject}
                  className={cn(
                    "flex flex-col justify-between rounded-2xl bg-card p-7 sm:p-8",
                    better ? "border-2 border-primary/50" : "border border-border/70",
                  )}
                >
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <h3 className={cn(serif.className, "text-[22px] font-medium sm:font-semibold text-foreground")}>{plan.title}</h3>
                      {better ? (
                        <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">{c.pricing.plans.best}</span>
                      ) : null}
                    </div>
                    <p className="mb-5 text-sm text-muted-foreground">{plan.sub}</p>
                    <p className="mb-5">
                      <span className={cn(serif.className, "text-[36px] font-medium text-foreground sm:text-[44px] sm:font-semibold")}>{plan.price}</span>
                      <span className="text-sm text-muted-foreground">{plan.per}</span>
                      <span className="mt-1.5 block text-xs font-semibold text-foreground">{plan.tax}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{plan.monthly}</span>
                      {better ? (
                        <span className="mt-1 block text-xs font-semibold text-foreground">{c.pricing.plans.save}</span>
                      ) : null}
                    </p>
                    <ul className="mb-7 flex flex-col gap-2.5 text-sm text-foreground">
                      {plan.items.map((t) => (
                        <li key={t} className="flex items-start gap-2">
                          <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`}
                    className={cn(
                      better
                        ? primaryCta
                        : "rounded-xl bg-muted text-center text-sm font-semibold text-foreground transition-colors hover:bg-accent",
                      "w-full py-3.5",
                    )}
                  >
                    {plan.cta}
                  </a>
                </div>
              ))}
            </div>

            {/* Same software, two differences: spelled out plainly */}
            <div className="mx-auto mt-6 grid max-w-6xl grid-cols-1 gap-5 md:grid-cols-2">
              <div className="rounded-2xl border border-border/70 bg-card p-6 sm:p-7">
                <h3 className={cn(serif.className, "mb-4 text-lg font-medium sm:font-semibold text-foreground")}>{c.pricing.plans.sameTitle}</h3>
                <ul className="grid grid-cols-1 gap-2.5 text-sm text-muted-foreground sm:grid-cols-2">
                  {c.pricing.plans.sameItems.map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {t}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-border/70 bg-card p-6 sm:p-7">
                <h3 className={cn(serif.className, "mb-4 text-lg font-medium sm:font-semibold text-foreground")}>{c.pricing.plans.diffTitle}</h3>
                <div className="divide-y divide-border text-sm">
                  <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-3 pb-2 text-xs font-bold text-muted-foreground">
                    {c.pricing.plans.diffHead.map((h, i) => (
                      <span key={i}>{h}</span>
                    ))}
                  </div>
                  {c.pricing.plans.diffRows.map(([label, six, twelve]) => (
                    <div key={label} className="grid grid-cols-[1.3fr_1fr_1fr] gap-3 py-3">
                      <span className="font-medium text-foreground">{label}</span>
                      <span className="text-muted-foreground">{six}</span>
                      <span className="text-foreground">{twelve}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Plain promises, each one something the app really does */}
            <ul className="mx-auto mt-8 grid max-w-6xl grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {c.pricing.plans.trust.map((item, i) => {
                const Icon = [ShieldCheck, Mail, Receipt, Lock][i] ?? ShieldCheck;
                return (
                  <li key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">{item.text}</span>
                    </span>
                  </li>
                );
              })}
            </ul>

            <p className="mx-auto mt-8 max-w-2xl text-center text-sm text-muted-foreground">{c.pricing.plans.howTo}</p>
            <p className="mx-auto mt-2 max-w-2xl text-center text-xs text-muted-foreground">{c.pricing.plans.gstNote}</p>
            <p className="mt-3 text-center text-sm text-muted-foreground">
              {c.pricing.questions}{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary underline">{SUPPORT_EMAIL}</a>
              {WHATSAPP_NUMBER ? (
                <>
                  {" · "}
                  <a href={waLink(c.wa.msgPricing)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#128C7E] underline">
                    <WhatsAppIcon className="size-3.5 shrink-0" />
                    {c.wa.ask}
                  </a>
                </>
              ) : null}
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
              {WHATSAPP_NUMBER ? (
                <>
                  {" "}
                  <a href={waLink(c.wa.msgFaq)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#128C7E] underline">
                    <WhatsAppIcon className="size-3.5 shrink-0" />
                    {c.wa.ask}
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </section>

        {/* 15. Final CTA */}
        <section className="py-8 sm:py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-8">
            <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#047857] to-[#064e3b] p-7 text-white shadow-2xl sm:p-12">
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
                <BrandLogo size="md" showIcon={false} />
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
                <a href={waLink(c.wa.msgGeneral)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-foreground hover:underline">
                  <WhatsAppIcon className="size-4 shrink-0 text-[#25D366]" />
                  <span>
                    {c.footer.whatsappUs}: +91 {SUPPORT_WHATSAPP_NUMBER.slice(0, 5)} {SUPPORT_WHATSAPP_NUMBER.slice(5)}
                  </span>
                </a>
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
            target={WHATSAPP_NUMBER ? "_blank" : undefined}
            rel={WHATSAPP_NUMBER ? "noopener noreferrer" : undefined}
            aria-label={WHATSAPP_NUMBER ? c.wa.chat : c.menu.support}
            className={cn("flex size-12 shrink-0 items-center justify-center rounded-full", WHATSAPP_NUMBER ? "bg-[#25D366] text-white shadow-sm" : "bg-muted text-foreground")}
          >
            {WHATSAPP_NUMBER ? <WhatsAppIcon className="size-6" /> : <Mail className="size-6" aria-hidden />}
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

      {/* Desktop: one floating WhatsApp button, bottom right. Sits below the scroll-to-top button (which rises to about
          5.25rem on fine-pointer screens) so the two never overlap; hidden on phones, which have the bottom bar above. */}
      {WHATSAPP_NUMBER ? (
        <a
          href={waLink(c.wa.msgGeneral)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={c.wa.chat}
          className="group fixed bottom-5 right-6 z-40 hidden h-12 items-center overflow-hidden rounded-full bg-[#25D366] text-white shadow-lg transition-[width,transform] duration-200 hover:scale-[1.03] active:scale-95 lg:inline-flex"
        >
          <span className="flex size-12 shrink-0 items-center justify-center">
            <WhatsAppIcon className="size-6" />
          </span>
          <span className="max-w-0 overflow-hidden whitespace-nowrap text-sm font-semibold opacity-0 transition-all duration-200 group-hover:max-w-[16rem] group-hover:pr-4 group-hover:opacity-100 group-focus-visible:max-w-[16rem] group-focus-visible:pr-4 group-focus-visible:opacity-100">
            {c.wa.chat}
          </span>
        </a>
      ) : null}
    </div>
  );
}
