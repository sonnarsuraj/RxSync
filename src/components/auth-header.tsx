import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
import { cn } from "@/lib/utils";

/**
 * The top bar of every signed-out page (sign up, log in, first-time setup, verify e-mail, reset password): the logo on the
 * left, and on the right one tidy row of three same-height controls (Back to home, Chat with support, Language). One
 * component so the pages cannot drift apart again. On a phone the support pill and the language button shrink to round
 * icons and "Back to home" is dropped, so nothing ever overlaps or wraps.
 */
export function AuthHeader({
  trialBadge,
  backLabel,
  supportNote,
  wide = false,
}: {
  /** Small "14-day free trial" tag next to the logo (sign up only). */
  trialBadge?: string;
  /** Shows a "Back to home" link when given. */
  backLabel?: string;
  /** Pre-filled into the support WhatsApp message so support knows what the person was doing. */
  supportNote: string;
  wide?: boolean;
}) {
  return (
    <header className={cn("z-20 flex w-full items-center justify-between gap-3 border-b border-border/40 pb-4", wide ? "max-w-6xl" : "max-w-5xl")}>
      <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="RxSync">
        <BrandLogo size="md" priority />
        {trialBadge ? (
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[0.6875rem] font-bold text-emerald-700 md:inline-flex dark:text-emerald-400">
            <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden />
            {trialBadge}
          </span>
        ) : null}
      </Link>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {backLabel ? (
          <Link
            href="/"
            className="hidden h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:inline-flex"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            {backLabel}
          </Link>
        ) : null}
        <SupportWhatsAppLink variant="pill" note={supportNote} />
        <span className="inline-flex h-9 items-center rounded-full border border-border bg-card/70 transition-colors hover:bg-muted">
          <LanguageSwitcher compact />
        </span>
      </div>
    </header>
  );
}
