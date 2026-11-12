"use client";

import * as React from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { MobileNav } from "@/components/landing/mobile-nav";

export interface NavItem {
  href: string;
  label: string;
}

export interface LandingHeaderProps {
  nav: NavItem[];
  contactHref: string;
  whatsappNumber: string | null;
  labels: {
    login: string;
    startTrial: string;
    menu: {
      open: string;
      tagline: string;
      support: string;
      whatsapp: string;
    };
  };
}

export function LandingHeader({
  nav,
  contactHref,
  whatsappNumber,
  labels,
}: LandingHeaderProps) {
  return (
    <header className="fixed inset-x-0 top-0 z-50 w-full border-b border-border/50 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Clean Brand Logo */}
        <Link
          href="/"
          className="flex items-center gap-2 shrink-0 transition-opacity hover:opacity-90"
          aria-label="RxSync home"
        >
          <BrandLogo size="md" showIcon priority />
        </Link>

        {/* Center: Clean Corporate Navigation */}
        <nav
          className="hidden items-center gap-8 lg:flex"
          aria-label="Main navigation"
        >
          {nav.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right: Language, Sign in, and Primary CTA */}
        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <LanguageSwitcher variant="clean" />

          <Link
            href="/login"
            className="hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-block whitespace-nowrap"
          >
            {labels.login}
          </Link>

          <Link
            href="/signup"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-xs sm:text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 active:scale-[0.99] whitespace-nowrap shrink-0"
          >
            {labels.startTrial}
          </Link>

          <MobileNav
            nav={nav}
            contactHref={contactHref}
            whatsappNumber={whatsappNumber}
            labels={{
              open: labels.menu.open,
              tagline: labels.menu.tagline,
              support: labels.menu.support,
              whatsapp: labels.menu.whatsapp,
              login: labels.login,
              startTrial: labels.startTrial,
            }}
          />
        </div>
      </div>
    </header>
  );
}
