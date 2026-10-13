"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import JsBarcode from "jsbarcode";
import { Printer, Search, Tags, Trash2, Wand2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { linkBarcodeToMedicine } from "@/lib/actions/medicines";
import { ean13CheckDigit, internalBarcodeFor } from "@/lib/barcode-match";

export type LabelMedicine = { id: number; name: string; barcode: string | null };

// Common sticker sheets on A4 with a 6mm page margin (210 - 12 = 198mm wide, 297 - 12 = 285mm tall).
const PRESETS = [
  { id: "24", cols: 3, rows: 8, w: 66, h: 33 },
  { id: "40", cols: 4, rows: 10, w: 48, h: 28 },
  { id: "12", cols: 2, rows: 6, w: 99, h: 47 },
] as const;

const isValidEan13 = (v: string) => /^\d{13}$/.test(v) && ean13CheckDigit(v.slice(0, 12)) === Number(v[12]);

function Barcode({ value, height }: { value: string; height: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const options = { height, margin: 0, fontSize: 11, textMargin: 1, width: 1.6, displayValue: true };
    try {
      // EAN-13 when the number is a valid one (what scanners expect); otherwise Code 128 handles any text.
      JsBarcode(ref.current, value, { ...options, format: isValidEan13(value) ? "EAN13" : "CODE128" });
    } catch {
      try {
        JsBarcode(ref.current, value, { ...options, format: "CODE128" });
      } catch {
        // Unprintable value: leave the label's barcode area empty rather than crash the page.
      }
    }
  }, [value, height]);
  return <svg ref={ref} className="h-full w-full" preserveAspectRatio="xMidYMid meet" />;
}

export function LabelsClient({ medicines }: { medicines: LabelMedicine[] }) {
  const t = useTranslations("Labels");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Record<number, number>>({}); // medicine id -> copies
  const [codes, setCodes] = useState<Record<number, string>>({}); // codes assigned in this session
  const [presetId, setPresetId] = useState<(typeof PRESETS)[number]["id"]>("24");
  const [isAssigning, startAssign] = useTransition();

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const byId = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const codeOf = (m: LabelMedicine) => codes[m.id] ?? m.barcode;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return medicines.filter((m) => m.name.toLowerCase().includes(q) || (m.barcode ?? "").includes(q)).slice(0, 8);
  }, [medicines, query]);

  const chosen = Object.keys(selected)
    .map((id) => byId.get(Number(id)))
    .filter((m): m is LabelMedicine => !!m);
  const withoutCode = chosen.filter((m) => !codeOf(m));

  const labels: LabelMedicine[] = [];
  for (const m of chosen) {
    const copies = selected[m.id] ?? 0;
    if (!codeOf(m)) continue;
    for (let i = 0; i < copies; i++) labels.push(m);
  }
  const perPage = preset.cols * preset.rows;
  const pages = Math.max(1, Math.ceil(labels.length / perPage));

  function add(m: LabelMedicine) {
    setSelected((prev) => (prev[m.id] ? prev : { ...prev, [m.id]: 1 }));
    setQuery("");
  }

  function assignCodes() {
    startAssign(async () => {
      let ok = 0;
      let failed = 0;
      for (const m of withoutCode) {
        const code = internalBarcodeFor(m.id);
        const res = await linkBarcodeToMedicine(m.id, code);
        if (res.error) failed++;
        else {
          ok++;
          setCodes((prev) => ({ ...prev, [m.id]: code }));
        }
      }
      if (ok) toast.success(t("assigned", { count: ok }));
      if (failed) toast.error(t("assignFailed", { count: failed }));
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Everything except the sheet disappears when printing. */}
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 6mm; }
          body * { visibility: hidden !important; }
          .label-sheet, .label-sheet * { visibility: visible !important; }
          .label-sheet { position: absolute; left: 0; top: 0; }
        }
      `}</style>

      <div className="flex flex-col gap-4 print:hidden">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches[0]) {
                  e.preventDefault();
                  add(matches[0]);
                }
              }}
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
              className="pl-9"
            />
            {matches.length > 0 ? (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md">
                {matches.map((m) => (
                  <button key={m.id} type="button" onClick={() => add(m)} className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent">
                    <span className="min-w-0 truncate font-medium">{m.name}</span>
                    {!codeOf(m) ? <Badge variant="warning">{t("noBarcode")}</Badge> : <span className="shrink-0 font-mono text-xs text-muted-foreground">{codeOf(m)}</span>}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">{t("sheet")}</span>
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPresetId(p.id)}
                aria-pressed={presetId === p.id}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${presetId === p.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}
              >
                {t("preset", { count: p.cols * p.rows, cols: p.cols, rows: p.rows, w: p.w, h: p.h })}
              </button>
            ))}
          </div>
        </div>

        {chosen.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-4 py-10 text-center">
            <Tags className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {chosen.map((m) => (
              <div key={m.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{m.name}</p>
                  {codeOf(m) ? <p className="font-mono text-xs text-muted-foreground">{codeOf(m)}</p> : <Badge variant="warning">{t("noBarcode")}</Badge>}
                </div>
                <Input
                  inputMode="numeric"
                  aria-label={t("copies")}
                  value={String(selected[m.id] ?? 1)}
                  onChange={(e) => {
                    const n = Math.min(500, Math.max(0, Number(e.target.value.replace(/[^\d]/g, "")) || 0));
                    setSelected((prev) => ({ ...prev, [m.id]: n }));
                  }}
                  className="h-9 w-20 text-center"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSelected((prev) => {
                      const next = { ...prev };
                      delete next[m.id];
                      return next;
                    })
                  }
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t("remove")}
                  title={t("remove")}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {chosen.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">
              {t("summary", { labels: labels.length, pages })}
              {withoutCode.length > 0 ? ` · ${t("needCodes", { count: withoutCode.length })}` : ""}
            </p>
            <div className="flex items-center gap-2">
              {withoutCode.length > 0 ? (
                <Button type="button" variant="outline" className="gap-1.5" disabled={isAssigning} loading={isAssigning} onClick={assignCodes}>
                  <Wand2 className="size-4" />
                  {t("generate", { count: withoutCode.length })}
                </Button>
              ) : null}
              <Button type="button" className="gap-1.5" disabled={labels.length === 0} onClick={() => window.print()}>
                <Printer className="size-4" />
                {t("print")}
              </Button>
            </div>
          </div>
        ) : null}
        {withoutCode.length > 0 ? <p className="text-xs text-muted-foreground print:hidden">{t("generateHint")}</p> : null}
      </div>

      {/* The printable sheet(s) */}
      {labels.length > 0 ? (
        <div className="overflow-x-auto print:overflow-visible">
          <div
            className="label-sheet mx-auto grid bg-white text-black shadow-sm print:shadow-none"
            style={{ gridTemplateColumns: `repeat(${preset.cols}, ${preset.w}mm)`, gridAutoRows: `${preset.h}mm`, width: `${preset.cols * preset.w}mm` }}
          >
            {labels.map((m, i) => (
              <div
                key={`${m.id}-${i}`}
                className="flex flex-col items-stretch justify-between overflow-hidden border border-dashed border-gray-300 p-[1.5mm] print:border-transparent"
                style={{ breakInside: "avoid" }}
              >
                <p className="line-clamp-2 text-center text-[8.5pt] font-semibold leading-tight">{m.name}</p>
                <div className="min-h-0 flex-1">
                  <Barcode value={codeOf(m)!} height={Math.max(20, Math.round(preset.h * 1.1))} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
