"use client";

import * as React from "react";
import { getImageProps } from "next/image";
import {
  AlertTriangle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Pause,
  Play,
  Receipt,
  ScanLine,
} from "lucide-react";
import type { HeroSlide, HeroSlideIcon, LandingCopy } from "@/components/landing/landing-copy";
import { cn } from "@/lib/utils";

const SLIDE_INTERVAL_MS = 5500;

const SLIDE_ICONS: Record<HeroSlideIcon, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  pos: Receipt,
  scan: ScanLine,
  expiry: AlertTriangle,
  udhaar: MessageCircle,
  insights: BarChart3,
};

const TONE_CLASSES = {
  success: {
    pillLight: "bg-success/10 text-success",
    iconWrapLight: "bg-success/10 text-success",
  },
  warning: {
    pillLight: "bg-amber-100 text-warning dark:bg-amber-400/15",
    iconWrapLight: "bg-amber-100 text-warning dark:bg-amber-400/15",
  },
  primary: {
    pillLight: "bg-primary/10 text-primary",
    iconWrapLight: "bg-primary/10 text-primary",
  },
} as const;

function ArtDirectedSlideImage({
  slide,
  shouldLoadEager,
  isFirst,
}: {
  slide: HeroSlide;
  shouldLoadEager: boolean;
  isFirst: boolean;
}) {
  const loading = shouldLoadEager ? "eager" : "lazy";
  const fetchPriority = isFirst ? "high" : undefined;

  const {
    props: { srcSet: desktop },
  } = getImageProps({
    alt: slide.alt,
    sizes: "100vw",
    width: 2688,
    height: 1512,
    quality: 95,
    src: slide.src,
    loading,
    fetchPriority,
  });

  const {
    props: { srcSet: tablet },
  } = getImageProps({
    alt: slide.alt,
    sizes: "100vw",
    width: 2016,
    height: 1512,
    quality: 95,
    src: slide.tabletSrc,
    loading,
    fetchPriority,
  });

  const {
    props: imgRest,
  } = getImageProps({
    alt: slide.alt,
    sizes: "100vw",
    width: 1512,
    height: 1512,
    quality: 95,
    src: slide.mobileSrc,
    loading,
    fetchPriority,
  });

  return (
    <picture className="block size-full">
      <source media="(min-width: 1024px)" srcSet={desktop} />
      <source media="(min-width: 640px)" srcSet={tablet} />
      <img
        {...imgRest}
        alt={slide.alt}
        className="size-full object-cover object-center lg:object-[70%_25%]"
      />
    </picture>
  );
}

interface HeroCarouselProps {
  hero: LandingCopy["hero"];
  children: React.ReactNode;
}

export function HeroCarousel({ hero, children }: HeroCarouselProps) {
  const slides = hero.slides;
  const total = slides.length;
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [isUserPaused, setIsUserPaused] = React.useState(false);
  const [isHoverPaused, setIsHoverPaused] = React.useState(false);
  const [isFocusPaused, setIsFocusPaused] = React.useState(false);
  const [isDocumentHidden, setIsDocumentHidden] = React.useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = React.useState(false);

  const touchStartRef = React.useRef<{ x: number; y: number } | null>(null);
  const mobilePillRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const isPaused = isUserPaused || isHoverPaused || isFocusPaused || isDocumentHidden || prefersReducedMotion;

  const goTo = React.useCallback(
    (index: number) => {
      setActiveIndex(((index % total) + total) % total);
    },
    [total],
  );

  const goNext = React.useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % total);
  }, [total]);

  const goPrev = React.useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onMotionChange);
    const raf = requestAnimationFrame(() => setPrefersReducedMotion(mq.matches));

    const onVisibility = () => setIsDocumentHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  React.useEffect(() => {
    if (isPaused || total <= 1) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isPaused, total]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const handleSelectScenario = (idx: number) => {
    goTo(idx);
    const pill = mobilePillRefs.current[idx];
    if (pill) {
      pill.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "nearest", inline: "center" });
    }
  };

  const activeSlide = slides[activeIndex] ?? slides[0];
  const ActiveIcon = SLIDE_ICONS[activeSlide.icon];
  const tone = TONE_CLASSES[activeSlide.cardTone];
  const counterLabel = hero.carouselControls.slideOf
    .replace("{n}", String(activeIndex + 1))
    .replace("{total}", String(total));

  return (
    <section
      aria-roledescription="carousel"
      aria-label={hero.carouselControls.regionLabel}
      onMouseEnter={() => setIsHoverPaused(true)}
      onMouseLeave={() => setIsHoverPaused(false)}
      onFocusCapture={() => setIsFocusPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocusPaused(false);
        }
      }}
      onKeyDown={handleKeyDown}
      className="relative flex w-full flex-col overflow-hidden bg-background lg:h-[calc(100svh-4rem)] lg:min-h-[560px] lg:max-h-[840px]"
    >
      {/* Main hero stage:
          - Mobile (< 640px): 1:1 stage matching 1512x1512 mobile images
          - iPad (640px-1023px): 4:3 stage matching 2016x1512 tablet images
          - Desktop (1024px+): flex-1 fills exact remaining viewport height above the bottom scenario bar */}
      <div className="relative w-full lg:flex lg:min-h-0 lg:flex-1 lg:items-center">
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative aspect-square w-full overflow-hidden bg-[#041813] sm:aspect-[4/3] lg:aspect-auto lg:absolute lg:inset-0 lg:h-full"
        >
          {slides.map((slide, idx) => {
            const isActive = idx === activeIndex;
            const shouldLoadEager = idx <= 1 || isActive || idx === (activeIndex + 1) % total;
            return (
              <div
                key={slide.id}
                aria-hidden={!isActive}
                className={cn(
                  "absolute inset-0 transition-opacity duration-700 ease-out",
                  isActive ? "z-0 opacity-100" : "pointer-events-none z-0 opacity-0",
                )}
              >
                <ArtDirectedSlideImage
                  slide={slide}
                  shouldLoadEager={shouldLoadEager}
                  isFirst={idx === 0}
                />
              </div>
            );
          })}

          {/* Desktop directional dark-emerald scrim on left for sharp typography; right subject & counter stay clear */}
          <div
            aria-hidden
            className="hidden lg:block lg:absolute lg:inset-0 lg:bg-[linear-gradient(95deg,rgba(4,24,19,0.94)_0%,rgba(4,24,19,0.82)_34%,rgba(4,24,19,0.38)_54%,rgba(4,24,19,0.06)_76%,rgba(4,24,19,0)_100%)]"
          />

          {/* Mobile/iPad subtle edge controls */}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 items-center justify-between px-2.5 sm:px-4 lg:hidden">
            <button
              type="button"
              onClick={goPrev}
              aria-label={hero.carouselControls.previous}
              className="pointer-events-auto flex size-9 items-center justify-center rounded-full border border-white/25 bg-[#041813]/65 text-white shadow-md backdrop-blur-md transition-colors hover:bg-[#041813]/85"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={hero.carouselControls.next}
              className="pointer-events-auto flex size-9 items-center justify-center rounded-full border border-white/25 bg-[#041813]/65 text-white shadow-md backdrop-blur-md transition-colors hover:bg-[#041813]/85"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>

          {/* Mobile/iPad dot indicator */}
          <div className="absolute inset-x-0 bottom-2.5 z-10 flex items-center justify-center gap-1.5 lg:hidden">
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => handleSelectScenario(idx)}
                aria-label={slide.tabLabel}
                aria-current={idx === activeIndex ? "true" : undefined}
                className={cn(
                  "h-2 rounded-full transition-all shadow-xs",
                  idx === activeIndex ? "w-6 bg-emerald-400" : "w-2 bg-white/75 hover:bg-white",
                )}
              />
            ))}
          </div>
        </div>

        {/* Mobile/iPad live scenario summary + horizontal pill switcher (cleanly below photo) */}
        <div className="border-b border-border/70 bg-card lg:hidden">
          <div className="mx-auto flex max-w-[1240px] flex-col gap-2.5 px-4 py-3 sm:px-8">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", tone.iconWrapLight)}>
                  <ActiveIcon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold", tone.pillLight)}>
                      {activeSlide.badge}
                    </span>
                    <span className="text-[11px] font-medium text-muted-foreground" aria-label={counterLabel}>
                      {activeIndex + 1}/{total}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-semibold text-foreground sm:text-sm">
                    {activeSlide.cardTitle} <span className="font-normal text-muted-foreground">· {activeSlide.cardSub}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsUserPaused((p) => !p)}
                aria-label={isUserPaused ? hero.carouselControls.play : hero.carouselControls.pause}
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted/60 text-foreground hover:bg-muted"
              >
                {isUserPaused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
              </button>
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
              {slides.map((slide, idx) => {
                const Icon = SLIDE_ICONS[slide.icon];
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    ref={(el) => {
                      mobilePillRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => handleSelectScenario(idx)}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all",
                      isActive
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "border border-border/70 bg-muted/50 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    <span>{slide.tabLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Foreground editorial copy (below photo on <lg, left column over scrim on lg+) */}
        <div className="relative z-10 mx-auto w-full max-w-[1240px] px-4 pt-6 pb-8 sm:px-8 lg:grid lg:grid-cols-12 lg:items-center lg:gap-8 lg:py-6">
          <div className="lg:col-span-6 xl:col-span-5">{children}</div>
        </div>
      </div>

      {/* Desktop full-width scenario bar pinned cleanly at the bottom of the hero viewport (always above taskbar) */}
      <div className="hidden w-full shrink-0 border-t border-white/15 bg-[#041813] lg:block">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-8">
          <div className="grid flex-1 grid-cols-5 gap-1" role="group" aria-label={hero.carouselControls.regionLabel}>
            {slides.map((slide, idx) => {
              const Icon = SLIDE_ICONS[slide.icon];
              const isActive = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => goTo(idx)}
                  className={cn(
                    "group relative flex items-center justify-center gap-2 px-3 py-3 text-left text-xs font-semibold transition-colors xl:text-[13px]",
                    isActive
                      ? "bg-white/10 text-white"
                      : "text-slate-300 hover:bg-white/5 hover:text-white",
                  )}
                >
                  {isActive ? (
                    <span
                      key={`${slide.id}-${activeIndex}`}
                      aria-hidden
                      style={{
                        ["--hero-slide-ms" as string]: `${SLIDE_INTERVAL_MS}ms`,
                        animationPlayState: isPaused ? "paused" : "running",
                      }}
                      className="hero-slide-progress absolute inset-x-0 top-0 h-[2.5px] bg-emerald-400"
                    />
                  ) : null}
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      isActive ? "text-emerald-400" : "text-slate-400 group-hover:text-emerald-300",
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{slide.tabLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 py-2">
            <button
              type="button"
              onClick={goPrev}
              aria-label={hero.carouselControls.previous}
              className="flex size-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setIsUserPaused((p) => !p)}
              aria-label={isUserPaused ? hero.carouselControls.play : hero.carouselControls.pause}
              className="flex size-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              {isUserPaused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={hero.carouselControls.next}
              className="flex size-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
