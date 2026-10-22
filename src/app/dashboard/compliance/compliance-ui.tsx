"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toCsv } from "@/lib/compliance";

/** Print rules: only `.rx-print-area` is printed (the app shell is hidden), A4. */
export function PrintStyles({ landscape = false }: { landscape?: boolean }) {
  return (
    <style>{`
      .rx-print-only { display: none; }
      @media print {
        @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 10mm; }
        html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
        body * { visibility: hidden !important; }
        .rx-print-area, .rx-print-area * { visibility: visible !important; }
        .rx-print-area { position: absolute !important; left: 0; top: 0; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; background: #fff !important; color: #000 !important; }
        .rx-print-only { display: block !important; }
        .rx-print-area .rx-scroll { overflow: visible !important; }
        .rx-print-area table { font-size: 9pt !important; width: 100% !important; border-collapse: collapse; }
        .rx-print-area th, .rx-print-area td { border: 1px solid #999 !important; padding: 3px 5px !important; background: #fff !important; color: #000 !important; }
        .rx-print-area tr { page-break-inside: avoid; }
        .rx-print-area .rx-flag { background: #fff !important; color: #000 !important; font-weight: 700; text-decoration: underline; }
      }
    `}</style>
  );
}

/** Wrap the printable part of a page; the heading block only shows on paper. */
export function PrintSheet({
  title,
  subtitle,
  storeName,
  landscape,
  children,
}: {
  title: string;
  subtitle?: string;
  storeName?: string;
  landscape?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("Compliance");
  return (
    <div className="rx-print-area">
      <PrintStyles landscape={landscape} />
      <div className="rx-print-only mb-3">
        <p className="text-base font-bold">{storeName}</p>
        <p className="text-sm font-semibold">{title}</p>
        {subtitle ? <p className="text-xs">{subtitle}</p> : null}
        {/* Clock text differs between the server and browser render: let the browser value win without a hydration error. */}
        <p className="text-xs" suppressHydrationWarning>{t("printedOn", { date: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) })}</p>
      </div>
      {children}
    </div>
  );
}

export function PrintButton() {
  const t = useTranslations("Compliance");
  return (
    <Button type="button" variant="outline" size="sm" className="gap-1.5 whitespace-nowrap max-sm:h-10" onClick={() => window.print()}>
      <Printer className="h-4 w-4" />
      {t("print")}
    </Button>
  );
}

export function CsvButton({ filename, headers, rows, disabled }: { filename: string; headers: string[]; rows: unknown[][]; disabled?: boolean }) {
  const t = useTranslations("Compliance");
  const download = () => {
    // BOM so Excel reads Devanagari and the rupee sign correctly.
    const blob = new Blob(["﻿" + toCsv(headers, rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <Button type="button" variant="outline" size="sm" className="gap-1.5 whitespace-nowrap max-sm:h-10" onClick={download} disabled={disabled}>
      <Download className="h-4 w-4" />
      {t("exportCsv")}
    </Button>
  );
}

/** 1 / 7 / 30 / 90-day chips plus a custom from-to range, written to the URL so the server page re-queries. */
export function PeriodPicker({ fromKey, toKey, days, custom }: { fromKey: string; toKey: string; days: number; custom: boolean }) {
  const t = useTranslations("Compliance");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [from, setFrom] = useState(fromKey);
  const [to, setTo] = useState(toKey);
  // The period chips change the URL (and so these props) without remounting: keep the date fields in step.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFrom(fromKey);
    setTo(toKey);
  }, [fromKey, toKey]);

  const go = (next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v == null) sp.delete(k);
      else sp.set(k, v);
    }
    router.push(`${pathname}?${sp.toString()}`);
  };

  return (
    <div className="rx-no-print flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end print:hidden">
      <div className="flex flex-wrap gap-1.5">
        {[1, 7, 30, 90].map((d) => {
          const active = !custom && days === d;
          return (
            <button
              key={d}
              type="button"
              onClick={() => go({ days: String(d), from: null, to: null })}
              className={cn(
                "h-10 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors sm:h-8 sm:text-xs",
                active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              {d === 1 ? t("periodToday") : t("periodDays", { days: d })}
            </button>
          );
        })}
      </div>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (from && to) go({ from, to, days: null });
        }}
      >
        <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
          {t("periodFrom")}
          <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-10 w-[9.5rem] sm:h-8" />
        </label>
        <label className="flex flex-col gap-1 text-[0.6875rem] text-muted-foreground">
          {t("periodTo")}
          <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-10 w-[9.5rem] sm:h-8" />
        </label>
        <Button type="submit" variant="outline" size="sm" className="whitespace-nowrap max-sm:h-10">
          {t("periodApply")}
        </Button>
      </form>
    </div>
  );
}

export function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-10 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors sm:h-8 sm:text-xs",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>;
}

export function ReadOnlyNote() {
  const t = useTranslations("Compliance");
  return <p className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground print:hidden">{t("readOnlyNote")}</p>;
}
