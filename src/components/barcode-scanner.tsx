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
        { video: { facingMode: "environment" } },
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("scanBarcode")}</DialogTitle>
          <DialogDescription>{t("scanBarcodeDescription")}</DialogDescription>
        </DialogHeader>
        {securityError || error ? (
          <p className="text-sm text-destructive">{t(securityError ?? error ?? "cameraUnavailable")}</p>
        ) : (
          <video
            ref={videoRefCallback}
            className="aspect-video w-full rounded-md bg-black"
            autoPlay
            muted
            playsInline
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
