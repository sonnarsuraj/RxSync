"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ScanBarcode,
  Sparkles,
  ShieldCheck,
  Zap,
  MessageCircle,
  Clock,
  PackageSearch,
  Rocket,
  Lock,
  ArrowRight,
  Users,
  X,
  Store,
  UserCheck,
  Smartphone,
  HeartHandshake,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CounterSimulator } from "./counter-simulator";

const BANNERS = [
  {
    id: "pos-female",
    tag: "01. Priya (Senior Pharmacist)",
    title: "Your counter, your stock, your GST —",
    highlight: "in perfect sync.",
    subtitle:
      "Bill with 1-tap barcode scanning in 0.2s, auto-select FEFO batches before expiry, and print GST tax invoices instantly.",
    src: "/images/real-human-hero-1.jpg",
    mobileSrc: "/images/real-human-hero-mobile-1.jpg",
    icon: Zap,
    objectPos: "object-right",
  },
  {
    id: "pos-male",
    tag: "02. Rajesh (Pharmacy Owner)",
    title: "Empowering independent retail pharmacies with —",
    highlight: "lightning POS speed.",
    subtitle:
      "Seamless barcode billing, inventory deduction, and instant UPI payment QR codes right at your checkout counter.",
    src: "/images/real-human-hero-2.jpg",
    mobileSrc: "/images/real-human-hero-mobile-2.jpg",
    icon: Store,
    objectPos: "object-right",
  },
  {
    id: "udhaar-woman",
    tag: "03. Ananya & Patient (Customer Care)",
    title: "Delight your customers with —",
    highlight: "instant prescription bills.",
    subtitle:
      "Build customer trust with clear printed tax invoices, medication dosage guidance, and seamless checkout.",
    src: "/images/real-human-hero-3.jpg",
    mobileSrc: "/images/real-human-hero-mobile-3.jpg",
    icon: HeartHandshake,
    objectPos: "object-right",
  },
  {
    id: "counter-man",
    tag: "04. Leo (Counter Express)",
    title: "Zero-error barcode scanning & —",
    highlight: "FEFO batch selection.",
    subtitle:
      "Automatically pick earliest expiring stock first, prevent dead stock, and cut counter queue times by 60%.",
    src: "/images/real-human-hero-4.jpg",
    mobileSrc: "/images/real-human-hero-mobile-4.jpg",
    icon: ShieldCheck,
    objectPos: "object-right",
  },
  {
    id: "gstr-erp",
    tag: "05. Dr. Priya (Mobile ERP)",
    title: "Manage your pharmacy from anywhere —",
    highlight: "on your smartphone.",
    subtitle:
      "Real-time stock alerts, daily sales dashboards, and purchase orders right in the palm of your hand.",
    src: "/images/real-human-hero-5.jpg",
    mobileSrc: "/images/real-human-hero-mobile-5.jpg",
    icon: Smartphone,
    objectPos: "object-right",
  },
  {
    id: "multistore-team",
    tag: "06. Aarav & Neha (Pharmacy Team)",
    title: "Connect your entire pharmacy team —",
    highlight: "in real time.",
    subtitle:
      "Collaborative inventory management, store-wise sales analytics, and multi-staff role permissions.",
    src: "/images/real-human-hero-6.jpg",
    mobileSrc: "/images/real-human-hero-mobile-6.jpg",
    icon: Users,
    objectPos: "object-right",
  },
  {
    id: "senior-manager",
    tag: "07. Sarah (WhatsApp Khata)",
    title: "Zero paper khata books, 100% digital —",
    highlight: "udhaar collection.",
    subtitle:
      "Send automated payment links & digital receipt vouchers via WhatsApp in 1 click to collect customer dues 3x faster.",
    src: "/images/real-human-hero-7.jpg",
    mobileSrc: "/images/real-human-hero-mobile-7.jpg",
    icon: MessageCircle,
    objectPos: "object-right",
  },
  {
    id: "senior-citizen-care",
    tag: "08. Dr. Ramesh (Senior Mgr)",
    title: "Dedicated care for chronic patients with —",
    highlight: "refill reminders.",
    subtitle:
      "Automatic monthly prescription refill alerts, Schedule H drug registers, and personalized health accounts.",
    src: "/images/real-human-hero-8.jpg",
    mobileSrc: "/images/real-human-hero-mobile-8.jpg",
    icon: PackageSearch,
    objectPos: "object-right",
  },
  {
    id: "mobile-pos-man",
    tag: "09. Chloe (Mobile Checkout)",
    title: "Turn any tablet or phone into a —",
    highlight: "mobile checkout counter.",
    subtitle:
      "Bill customers anywhere on your store floor or home delivery with wireless barcode scanners & thermal printers.",
    src: "/images/real-human-hero-9.jpg",
    mobileSrc: "/images/real-human-hero-mobile-9.jpg",
    icon: ScanBarcode,
    objectPos: "object-right",
  },
  {
    id: "pharmacy-team-all",
    tag: "10. RxSync Store Network",
    title: "Trusted by independent pharmacies —",
    highlight: "across India.",
    subtitle:
      "From single retail medicine counters to multi-chain pharmacies, RxSync drives speed, accuracy, and higher profit.",
    src: "/images/real-human-hero-10.jpg",
    mobileSrc: "/images/real-human-hero-mobile-10.jpg",
    icon: UserCheck,
    objectPos: "object-right",
  },
];

// Only ever download the banner that's showing plus the one coming up next —
// mounting all 10 full-size photos at once (they're ~750KB each) tanks the
// hero's load time on the mobile networks most pharmacy owners are on.
// Indices accumulate (never removed) so a slide already fetched stays warm
// and keeps crossfading smoothly once its turn comes back around.
function withIndex(prev: { index: number; loaded: Set<number> }, index: number) {
  const next = (index + 1) % BANNERS.length;
  if (prev.loaded.has(index) && prev.loaded.has(next)) {
    return { index, loaded: prev.loaded };
  }
  const loaded = new Set(prev.loaded);
  loaded.add(index);
  loaded.add(next);
  return { index, loaded };
}

export function HeroBannerSlider() {
  const [slide, setSlide] = useState(() => ({
    index: 0,
    loaded: new Set([0, 1 % BANNERS.length]),
  }));
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [showSimulatorModal, setShowSimulatorModal] = useState(false);
  const currentIndex = slide.index;
  const loadedIndices = slide.loaded;

  const goToIndex = (index: number) => {
    setSlide((prev) => withIndex(prev, index));
  };

  useEffect(() => {
    if (!isAutoPlaying || showSimulatorModal) return;
    const timer = setInterval(() => {
      setSlide((prev) => withIndex(prev, (prev.index + 1) % BANNERS.length));
    }, 5000);
    return () => clearInterval(timer);
  }, [isAutoPlaying, showSimulatorModal]);

  const currentBanner = BANNERS[currentIndex];

  return (
    <div className="relative w-full min-h-screen flex flex-col justify-between overflow-hidden bg-black text-white">
      {/* ==================== DESKTOP BACKGROUND IMAGES (lg: and up) ==================== */}
      <div className="hidden lg:block absolute inset-0">
        {BANNERS.map((banner, idx) => {
          if (!loadedIndices.has(idx)) return null;
          return (
            <div
              key={banner.id}
              className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                idx === currentIndex ? "opacity-100 z-0" : "opacity-0 -z-10"
              }`}
            >
              <Image
                src={banner.src}
                alt={banner.title}
                fill
                sizes="(min-width: 1024px) 100vw, 0px"
                className={`object-cover ${banner.objectPos} w-full h-full`}
                priority={idx === 0}
              />
            </div>
          );
        })}
        {/* Desktop Gradient Scrims */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/50 to-transparent z-10 pointer-events-none max-w-4xl" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40 z-10 pointer-events-none" />
      </div>

      {/* ==================== MOBILE & IPAD VERTICAL BACKGROUND IMAGES (< lg) ==================== */}
      <div className="lg:hidden absolute inset-x-0 top-14 sm:top-16 bottom-0">
        {BANNERS.map((banner, idx) => {
          if (!loadedIndices.has(idx)) return null;
          return (
            <div
              key={banner.id}
              className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                idx === currentIndex ? "opacity-100 z-0" : "opacity-0 -z-10"
              }`}
            >
              <Image
                src={banner.mobileSrc}
                alt={banner.title}
                fill
                sizes="(max-width: 1023px) 100vw, 0px"
                className="object-cover object-top w-full h-full"
                priority={idx === 0}
              />
            </div>
          );
        })}
        {/* Mobile/iPad Gradient Scrim: Completely clear on upper photo section, dark overlay confined strictly to bottom text area */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/90 via-35% to-transparent z-10 pointer-events-none" />
      </div>

      {/* ==================== MOBILE & IPAD TEXT CONTENT (< lg) ==================== */}
      <div className="lg:hidden relative z-20 w-full max-w-xl sm:max-w-2xl mx-auto px-5 sm:px-8 pt-28 sm:pt-36 pb-8 min-h-screen flex flex-col justify-end gap-3.5 sm:gap-4 text-left">
        {/* Banner Display Title */}
        <h1 className="font-heading text-2xl sm:text-4xl font-black leading-tight tracking-tight text-white drop-shadow-xl">
          {currentBanner.title}{" "}
          <span className="bg-gradient-to-r from-[#a3d1aa] via-[#8fb894] to-[#7ca883] bg-clip-text text-transparent drop-shadow-md">
            {currentBanner.highlight}
          </span>
        </h1>

        {/* Banner Subtitle */}
        <p className="text-xs sm:text-base leading-relaxed text-gray-200 font-medium max-w-xl drop-shadow-md">
          {currentBanner.subtitle}
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-wrap items-center gap-3 w-full pt-1">
          <Button
            size="lg"
            render={<Link href="/signup" />}
            className="group gap-2 rounded-full px-5 py-3.5 sm:px-7 sm:py-5 font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xl shadow-primary/30 cursor-pointer text-xs sm:text-sm w-full sm:w-auto justify-center"
          >
            <Rocket className="h-4 w-4" />
            Start 14-Day Free Trial
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Button>

          <Button
            variant="outline"
            size="lg"
            render={<Link href="/login" />}
            className="hidden sm:inline-flex gap-2 rounded-full px-5 py-3.5 sm:px-6 sm:py-5 font-semibold border-white/30 bg-black/50 text-white backdrop-blur-md hover:bg-white/20 cursor-pointer text-xs sm:text-sm justify-center"
          >
            <Lock className="h-4 w-4 text-primary" />
            Sign In
          </Button>
        </div>

        {/* Trust Badges Strip */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-5 pt-3 text-xs font-semibold text-gray-300 border-t border-white/15 w-full mt-1">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>GST Invoicing Built-in</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-primary" />
            <span>Live in Under 5 Minutes</span>
          </div>
        </div>
      </div>

      {/* ==================== DESKTOP OVERLAY CONTENT (lg: and up) ==================== */}
      <div className="hidden lg:flex flex-col justify-between min-h-screen relative z-20 w-full">
        {/* Top Header Spacer */}
        <div className="h-24 w-full shrink-0" />

        {/* Left-Aligned Desktop Text */}
        <div className="mx-auto w-full max-w-7xl px-12 flex flex-col items-start gap-5 my-auto py-4">
          <div className="max-w-xl flex flex-col items-start gap-5">
            {/* Banner Display Title */}
            <h1 className="font-heading text-5xl lg:text-6xl font-black leading-[1.08] tracking-tight text-white drop-shadow-xl">
              {currentBanner.title}{" "}
              <span className="bg-gradient-to-r from-[#a3d1aa] via-[#8fb894] to-[#7ca883] bg-clip-text text-transparent drop-shadow-md">
                {currentBanner.highlight}
              </span>
            </h1>

            {/* Banner Subtitle */}
            <p className="text-lg leading-relaxed text-gray-200 font-medium max-w-md drop-shadow-md">
              {currentBanner.subtitle}
            </p>

            {/* CTA Buttons */}
            <div className="flex items-center gap-3.5 pt-2">
              <Button
                size="lg"
                render={<Link href="/signup" />}
                className="group gap-2 rounded-full px-7 py-6 font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xl shadow-primary/30 cursor-pointer text-sm transition-transform hover:scale-[1.02]"
              >
                <Rocket className="h-4.5 w-4.5" />
                Start 14-Day Free Trial
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Button>

              <Button
                variant="outline"
                size="lg"
                render={<Link href="/login" />}
                className="gap-2 rounded-full px-6 py-6 font-semibold border-white/30 bg-black/50 text-white backdrop-blur-md hover:bg-white/20 cursor-pointer text-sm"
              >
                <Lock className="h-4 w-4 text-primary" />
                Sign In
              </Button>
            </div>

            {/* Trust Badges Strip */}
            <div className="flex items-center gap-5 pt-4 text-xs font-semibold text-gray-300 border-t border-white/15 w-full max-w-md mt-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span>GST Invoicing Built-in</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                <span>Live in Under 5 Minutes</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* LIVE SCANNER MODAL IF TRIGGERED */}
      {showSimulatorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="relative rounded-3xl border border-emerald-500/30 bg-card p-6 shadow-2xl max-w-md w-full flex flex-col items-center text-foreground">
            <button
              type="button"
              onClick={() => setShowSimulatorModal(false)}
              className="absolute top-4 right-4 rounded-full p-2 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="mb-4 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                Live Barcode Counter POS
              </span>
            </div>
            <CounterSimulator />
          </div>
        </div>
      )}
    </div>
  );
}
