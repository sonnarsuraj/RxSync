"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import type { IScannerControls } from "@zxing/browser";
import { NotFoundException, ChecksumException, FormatException } from "@zxing/library";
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
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  // Base UI mounts the dialog's contents (including the <video>) slightly
  // after `open` flips true, so a plain useRef can still be null when this
  // effect runs. A callback ref re-fires once the element actually exists,
  // which is what we key the effect on below — otherwise ZXing silently
  // creates its own detached, invisible <video> element instead of erroring,
  // and the camera stream never reaches the one on screen.
  const videoRefCallback = useCallback((el: HTMLVideoElement | null) => {
    setVideoEl(el);
  }, []);
  const controlsRef = useRef<IScannerControls | null>(null);
  const [error, setError] = useState<string | null>(null);
  const securityError =
    open &&
    typeof window !== "undefined" &&
    (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
      ? "cameraRequiresHttps"
      : null;

  useEffect(() => {
    if (!open || !videoEl) return;
    let cancelled = false;

    if (securityError) {
      return;
    }

    const reader = new BrowserMultiFormatReader();

    reader
      .decodeFromConstraints(
        { 
          video: { 
            facingMode: "environment",
            width: { ideal: 1280 },
            height: { ideal: 720 }
          } 
        },
        videoEl,
        (result, err) => {
          if (cancelled) return;
          if (result) {
            onScanResult(result.getText());
            onOpenChange(false);
          }
          // These fire continuously between frames whenever a given frame
          // doesn't contain a decodable code — normal, not an error.
          if (
            err &&
            !(err instanceof NotFoundException) &&
            !(err instanceof ChecksumException) &&
            !(err instanceof FormatException)
          ) {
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
  }, [open, videoEl, onOpenChange, onScanResult, securityError]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-md sm:w-full sm:max-w-lg p-4 sm:p-6 rounded-2xl">
        <DialogHeader>
          <DialogTitle>{t("scanBarcode")}</DialogTitle>
          <DialogDescription>{t("scanBarcodeDescription")}</DialogDescription>
        </DialogHeader>
        {securityError || error ? (
          <p className="text-sm text-destructive">{t(securityError ?? error ?? "cameraUnavailable")}</p>
        ) : (
          <div className="relative overflow-hidden rounded-xl bg-black border border-border shadow-inner">
            <video
              ref={videoRefCallback}
              className="w-full h-[50vh] sm:h-auto sm:aspect-video object-cover"
              autoPlay
              muted
              playsInline
            />
            {/* Target Reticle Overlay */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-[70%] h-[40%] border-2 border-primary/50 rounded-lg shadow-[0_0_0_4000px_rgba(0,0,0,0.4)]" />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
