"use client";

import * as React from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import {
  Menu,
  Zap,
  PlayCircle,
  HelpCircle,
  CreditCard,
  Workflow,
  MessageCircle,
  Mail,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

interface NavItem {
  href: string;
  label: string;
}

interface MobileNavProps {
  nav: NavItem[];
  contactHref: string;
  whatsappNumber: string | null;
  labels: {
    open: string;
    tagline: string;
    support: string;
    whatsapp: string;
    login: string;
    startTrial: string;
  };
}

const SECTION_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "#features": Zap,
  "#how-it-works": Workflow,
  "#billing-demo": PlayCircle,
  "#pricing": CreditCard,
  "#faq": HelpCircle,
};

export function MobileNav({ nav, contactHref, whatsappNumber, labels }: MobileNavProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <button
            type="button"
            aria-label={labels.open}
            className="flex size-11 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted active:scale-95 lg:hidden"
          />
        }
      >
        <Menu className="size-5" aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-[85vw] max-w-sm flex-col justify-between border-l border-border bg-card p-6"
      >
        <div className="flex flex-col gap-6">
          <SheetHeader className="p-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BrandLogo size="md" showIcon priority />
                <SheetTitle className="sr-only">RxSync</SheetTitle>
              </div>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{labels.tagline}</p>
          </SheetHeader>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1.5">
            {nav.map((item) => {
              const Icon = SECTION_ICONS[item.href] || ChevronRight;
              const isDemo = item.href === "#billing-demo";
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted active:bg-muted/80"
                >
                  <span className="flex items-center gap-3">
                    <Icon className="size-4 text-primary" />
                    {item.label}
                  </span>
                  {isDemo ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      Live
                    </span>
                  ) : (
                    <ChevronRight className="size-4 text-muted-foreground" />
                  )}
                </a>
              );
            })}
          </nav>
        </div>

        {/* Footer CTAs in Menu */}
        <div className="flex flex-col gap-3 pt-6 border-t border-border">
          <Link
            href="/signup"
            onClick={() => setOpen(false)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-primary-foreground shadow-[0_2px_0_var(--primary-shadow)] active:translate-y-px"
          >
            <ShieldCheck className="size-4" />
            {labels.startTrial}
          </Link>
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/login"
              onClick={() => setOpen(false)}
              className="flex h-10 items-center justify-center rounded-xl border border-border bg-card text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {labels.login}
            </Link>
            <a
              href={contactHref}
              onClick={() => setOpen(false)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {whatsappNumber ? (
                <MessageCircle className="size-3.5 text-primary" />
              ) : (
                <Mail className="size-3.5 text-primary" />
              )}
              {whatsappNumber ? labels.whatsapp : labels.support}
            </a>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
