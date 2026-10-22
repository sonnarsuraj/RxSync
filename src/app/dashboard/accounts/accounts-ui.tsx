"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PrintStyles } from "../compliance/compliance-ui";

/** Wrap the printable part of a page; the heading block only shows on paper. */
export function PrintSheet({ title, subtitle, storeName, children }: { title: string; subtitle?: string; storeName?: string; children: ReactNode }) {
  const t = useTranslations("Accounts");
  return (
    <div className="rx-print-area">
      <PrintStyles />
      <div className="rx-print-only mb-3">
        <p className="text-base font-bold">{storeName}</p>
        <p className="text-sm font-semibold">{title}</p>
        {subtitle ? <p className="text-xs">{subtitle}</p> : null}
        <p className="text-xs" suppressHydrationWarning>{t("printedOn", { date: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) })}</p>
      </div>
      {children}
    </div>
  );
}

export function PrintButton() {
  const t = useTranslations("Accounts");
  return (
    <Button type="button" variant="outline" className="h-10 gap-1.5 whitespace-nowrap" onClick={() => window.print()}>
      <Printer className="size-4" />
      {t("print")}
    </Button>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-10 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors sm:h-8 sm:text-xs",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>;
}

export function ReadOnlyNote() {
  const t = useTranslations("Accounts");
  return <p className="rx-no-print rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground print:hidden">{t("readOnlyNote")}</p>;
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" | "bad" | "good" }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <p className="text-[0.6875rem] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-lg font-semibold tabular-nums",
          tone === "bad" && "text-red-700 dark:text-red-300",
          tone === "warn" && "text-amber-800 dark:text-amber-200",
          tone === "good" && "text-emerald-700 dark:text-emerald-300",
        )}
      >
        {value}
      </p>
    </div>
  );
}

/** Maps a server-action error code to a translated message. */
export function useErrorText() {
  const t = useTranslations("Accounts");
  return (code: string) => {
    const known = ["invalidInput", "forbidden", "dayLocked", "notSaved", "ownerOnly", "futureDay", "badTransition", "notFound"];
    return known.includes(code) ? t(`err_${code}` as never) : t("errSave");
  };
}
