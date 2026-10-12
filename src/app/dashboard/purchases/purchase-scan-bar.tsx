"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ScanLine } from "lucide-react";
import { BarcodeScannerDialog, type ScanOutcome } from "@/components/barcode-scanner-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsMobileDevice } from "@/hooks/use-is-mobile-device";
import { looksLikeBarcode } from "@/lib/barcode-match";
import { scanFeedback } from "@/lib/scan-feedback";

/**
 * "Scan to add" row for stock-in. A handheld gun types into the field (Enter, or a
 * quiet gap after a keystroke burst, submits it); phones/tablets get the camera too.
 * The parent decides what a scan means and reports back a ScanOutcome for feedback.
 */
export function PurchaseScanBar({
  onScan,
  onUnknown,
}: {
  onScan: (code: string, source: "camera" | "keyboard") => ScanOutcome;
  onUnknown: (code: string) => void;
}) {
  const t = useTranslations("Scanner");
  const tp = useTranslations("Purchases");
  const isMobile = useIsMobileDevice();
  const [value, setValue] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const burstStartRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function submit(code: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    burstStartRef.current = null;
    setValue("");
    const trimmed = code.trim();
    if (!trimmed) return;
    const outcome = onScan(trimmed, "keyboard");
    scanFeedback(outcome.ok ? "success" : "error");
  }

  function handleChange(next: string) {
    setValue(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!next) {
      burstStartRef.current = null;
      return;
    }
    burstStartRef.current ??= Date.now();
    if (looksLikeBarcode(next) && (Date.now() - burstStartRef.current) / next.length < 40) {
      timerRef.current = setTimeout(() => submit(next), 150);
    }
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-3 py-2">
      <ScanLine className="h-4 w-4 shrink-0 text-primary" />
      <Input
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Never let a scanner's Enter submit the purchase form.
            e.preventDefault();
            submit(value);
          }
        }}
        placeholder={tp("scanToAddPlaceholder")}
        aria-label={tp("scanToAdd")}
        autoComplete="off"
        className="h-9 flex-1 bg-background"
      />
      {isMobile ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setScannerOpen(true)}
          title={t("scanTitle")}
          className="shrink-0"
        >
          <ScanLine className="h-4 w-4" />
        </Button>
      ) : null}

      <BarcodeScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScan={(code) => {
          const outcome = onScan(code, "camera");
          scanFeedback(outcome.ok ? "success" : "error");
          return outcome;
        }}
        continuous
        onUnknown={(code) => {
          setScannerOpen(false);
          onUnknown(code);
        }}
        unknownActionLabel={tp("scanAddAsNew")}
        title={t("scanTitle")}
        hint={t("scanHint")}
        permissionDeniedMessage={t("cameraPermissionDenied")}
        unavailableMessage={t("cameraUnavailable")}
        insecureContextMessage={t("cameraRequiresHttps")}
      />
    </div>
  );
}
