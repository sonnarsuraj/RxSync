"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function BarcodeScanner({
  open,
  onOpenChange,
  onScanResult,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScanResult: (value: string) => void;
}) {
  const t = useTranslations("Billing");
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setError(null);
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const reader = new BrowserMultiFormatReader();

    reader
      .decodeFromConstraints(
        { video: { facingMode: "environment" } },
        videoRef.current!,
        (result, err) => {
          if (cancelled) return;
          if (result) {
            onScanResult(result.getText());
            onOpenChange(false);
          }
          // NotFoundException fires continuously between frames; ignore it.
          if (err && err.name !== "NotFoundException") {
            setError("scannerError");
          }
        },
      )
      .then((controls) => {
        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
        }
      })
      .catch(() => {
        if (!cancelled) setError("cameraUnavailable");
      });

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [open, onOpenChange, onScanResult]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("scanBarcode")}</DialogTitle>
          <DialogDescription>{t("scanBarcodeDescription")}</DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-destructive">{t(error)}</p>
        ) : (
          <video
            ref={videoRef}
            className="aspect-video w-full rounded-md bg-black"
            muted
            playsInline
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
