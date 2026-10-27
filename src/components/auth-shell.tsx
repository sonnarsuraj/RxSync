import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { LanguageSwitcher } from "@/components/language-switcher";
import { BrandLogo } from "@/components/brand-logo";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";

// Page frame shared by the email-verification and password-reset screens; the
// same glow / header / card / footer treatment as the login and signup pages.
export async function AuthShell({
  children,
  below,
}: {
  children: React.ReactNode;
  below?: React.ReactNode;
}) {
  const t = await getTranslations("Auth");

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background text-foreground overflow-hidden px-4 py-6 sm:px-6 sm:py-8">
      <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-96 w-[600px] rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-primary/5 blur-3xl" />

      <header className="w-full max-w-5xl flex items-center justify-between z-20 pb-4 border-b border-border/40">
        <Link href="/" className="inline-flex items-center">
          <BrandLogo size="md" priority />
        </Link>
        <div className="flex items-center gap-3">
          <SupportWhatsAppLink variant="text" note="I am stuck on a sign-in step." className="max-sm:hidden" />
          <SupportWhatsAppLink variant="icon" note="I am stuck on a sign-in step." className="sm:hidden" />
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="my-auto w-full max-w-[450px] flex flex-col gap-5 z-20 pt-4 pb-6">
        <div className="rounded-3xl border border-border/80 bg-card p-6 sm:p-8 shadow-xl shadow-primary/5 flex flex-col gap-5 backdrop-blur-md relative overflow-hidden">
          {children}
        </div>
        {below ? <div className="flex flex-col items-center gap-2 text-center">{below}</div> : null}
      </main>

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
