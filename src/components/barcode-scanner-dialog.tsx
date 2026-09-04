"use client";

import { useEffect, useRef, useState } from "react";
import { CameraOff, ScanLine } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type BarcodeScannerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (value: string) => void;
  title: string;
  hint: string;
  permissionDeniedMessage: string;
  unavailableMessage: string;
  insecureContextMessage: string;
};

/**
 * Camera-based barcode/QR scanner using @zxing/browser, loaded dynamically so
 * desktop bundles (which never render this open) don't pay for it. Only meant to be
 * mounted from mobile-gated call sites — see useIsMobileDevice — since desktop
 * pharmacy counters use a physical keyboard-wedge scanner instead.
 */
export function BarcodeScannerDialog({
  open,
  onOpenChange,
  onScan,
  title,
  hint,
  permissionDeniedMessage,
  unavailableMessage,
  insecureContextMessage,
}: BarcodeScannerDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    queueMicrotask(() => setError(null));

    async function start() {
      if (!window.isSecureContext) {
        setError(insecureContextMessage);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setError(unavailableMessage);
        return;
      }

      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (cancelled || !videoRef.current) return;

        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          videoRef.current,
          (result, _error, scanControls) => {
            if (result) {
              // Stop the continuous-scan loop immediately, synchronously, rather than
              // waiting for React to notice `open` flipped false and run this effect's
              // cleanup — that round-trip leaves the loop armed long enough to decode
              // the same still-visible barcode again and double-fire onScan.
              scanControls.stop();
              onScan(result.getText());
              onOpenChange(false);
            }
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;
      } catch (err) {
        if (cancelled) return;
        console.error("Barcode scanner init failed:", err);
        const isPermissionDenied =
          err instanceof DOMException &&
          (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
        setError(isPermissionDenied ? permissionDeniedMessage : unavailableMessage);
      }
    }

    start();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-0 overflow-hidden p-0">
        <DialogHeader className="p-4 pb-3">
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-primary" />
            {title}
          </DialogTitle>
        </DialogHeader>

        {error ? (
          <div className="flex flex-col items-center gap-2 px-6 pb-6 pt-2 text-center">
            <CameraOff className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{error}</p>
          </div>
        ) : (
          <>
            <div className="relative aspect-square w-full overflow-hidden bg-black">
              <video
                ref={videoRef}
                className="h-full w-full object-cover"
                muted
                playsInline
                autoPlay
              />
              <div className="pointer-events-none absolute inset-8 rounded-xl border-2 border-primary/80" />
            </div>
            <p className="p-4 text-center text-xs text-muted-foreground">{hint}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
