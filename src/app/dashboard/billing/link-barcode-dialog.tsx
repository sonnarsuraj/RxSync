"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Link2, Plus, ScanLine } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { linkBarcodeToMedicine } from "@/lib/actions/medicines";
import { scanFeedback } from "@/lib/scan-feedback";

type Candidate = { id: number; name: string; company: string | null; generic_name: string | null };

/**
 * Shown when a scanned barcode isn't in the catalog. The usual cause isn't a missing
 * product but a medicine that was added by name and never had its barcode saved, so
 * the fastest fix is "find it by name, tap, done" — which also teaches the catalog,
 * so that pack scans instantly from then on.
 */
export function LinkBarcodeDialog({
  barcode,
  storeId,
  onClose,
  onLinked,
  onAddNew,
}: {
  /** The unrecognised (canonical) barcode; the dialog is open while this is set. */
  barcode: string | null;
  storeId: number;
  onClose: () => void;
  /** Called after a successful link so the caller can re-run the scan and bill it. */
  onLinked: (barcode: string) => void;
  onAddNew: (barcode: string) => void;
}) {
  const t = useTranslations("Billing");
  const tScanner = useTranslations("Scanner");
  const supabase = createClient();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [linkingId, setLinkingId] = useState<number | null>(null);
  const seqRef = useRef(0);
  const open = barcode !== null;

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setQuery("");
      setResults([]);
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = query.trim().replace(/[,()%*\\]/g, " ");
    const seq = ++seqRef.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      // Only medicines with NO barcode yet: linking never overwrites an existing one.
      let qb = supabase
        .from("medicines")
        .select("id, name, company, generic_name")
        .eq("is_active", true)
        .is("barcode", null)
        .eq("store_id", storeId)
        .order("name")
        .limit(8);
      if (term) qb = qb.or(`name.ilike.%${term}%,generic_name.ilike.%${term}%`);
      const { data } = await qb;
      if (seq !== seqRef.current) return;
      setResults(data ?? []);
      setLoading(false);
    }, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open, storeId]);

  async function link(candidate: Candidate) {
    if (!barcode || linkingId !== null) return;
    setLinkingId(candidate.id);
    const res = await linkBarcodeToMedicine(candidate.id, barcode);
    setLinkingId(null);

    if (res.error) {
      scanFeedback("error");
      toast.error(
        res.error === "notAllowed"
          ? t("linkBarcodeNotAllowed")
          : res.error === "duplicateBarcode"
            ? t("linkBarcodeDuplicate")
            : res.error === "alreadyLinked"
              ? t("linkBarcodeAlreadyLinked")
              : t("linkBarcodeFailed"),
      );
      return;
    }

    toast.success(t("linkBarcodeSuccess", { name: candidate.name }));
    onLinked(barcode);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md gap-3">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-primary" />
            {t("linkBarcodeTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("linkBarcodeDescription")}{" "}
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{barcode}</span>
          </DialogDescription>
        </DialogHeader>

        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("linkBarcodeSearchPlaceholder")}
          autoComplete="off"
        />

        <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
          {loading && results.length === 0 ? (
            <p className="p-3 text-center text-sm text-muted-foreground">…</p>
          ) : results.length === 0 ? (
            <p className="p-3 text-center text-sm text-muted-foreground">{t("linkBarcodeNoMatches")}</p>
          ) : (
            results.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={linkingId !== null}
                onClick={() => void link(m)}
                className="flex w-full items-center justify-between gap-2 rounded-md p-2 text-left text-sm transition-colors hover:bg-accent disabled:opacity-60"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.company ?? m.generic_name ?? "—"}</p>
                </div>
                <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
                  <Link2 className="h-3.5 w-3.5" />
                  {tScanner("linkAction")}
                </span>
              </button>
            ))
          )}
        </div>

        <p className="text-xs text-muted-foreground">{t("linkBarcodeHint")}</p>

        <div className="flex justify-between gap-2 pt-1">
          <Button type="button" variant="outline" onClick={() => barcode && onAddNew(barcode)} className="gap-1.5">
            <Plus className="h-4 w-4" />
            {t("linkBarcodeAddNew")}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("linkBarcodeSkip")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
