"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CameraOff, Check, ImageUp, Link2, ScanLine, X, Zap, ZapOff } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { scanFeedback } from "@/lib/scan-feedback";

/** What the caller reports back for one scan, shown in the "keep scanning" list. */
export type ScanOutcome = {
  ok: boolean;
  label: string;
  /** Set when the code isn't in the catalog, so the list can offer a "link it" action. */
  unknownCode?: string;
};

type RecentScan = ScanOutcome & { id: number; count: number };

type BarcodeScannerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: (value: string) => void | ScanOutcome | Promise<void | ScanOutcome>;
  title: string;
  hint: string;
  permissionDeniedMessage: string;
  unavailableMessage: string;
  insecureContextMessage: string;
  /**
   * Offer a "keep scanning" mode: the camera stays open after each read, with a
   * cooldown so the same still-visible code isn't counted twice. Callers that pass
   * this should return a ScanOutcome from onScan so the list can show what happened.
   */
  continuous?: boolean;
  /** Called with the code when the user taps "link" on an unrecognised scan. */
  onUnknown?: (code: string) => void;
  /** Label for the unrecognised-scan action (defaults to "Link"). */
  unknownActionLabel?: string;
};

// A code has to leave the frame for this long before the same code counts again —
// otherwise a box held steady under the camera would be added every frame.
const SAME_CODE_COOLDOWN_MS = 2000;
const KEEP_SCANNING_KEY = "rxsync_scan_continuous";

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };

/**
 * Restricting zxing to the formats a pharmacy pack actually carries (and shortening its
 * default 500 ms gap between decode attempts) is what makes the camera feel quick —
 * the default tries every format twice a second.
 */
async function createReader() {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import("@zxing/browser"),
    import("@zxing/library"),
  ]);
  const hints = new Map<import("@zxing/library").DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
    BarcodeFormat.DATA_MATRIX,
    BarcodeFormat.QR_CODE,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, {
    delayBetweenScanAttempts: 100,
    delayBetweenScanSuccess: 400,
  });
}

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
  continuous = false,
  onUnknown,
  unknownActionLabel,
}: BarcodeScannerDialogProps) {
  const t = useTranslations("Scanner");
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keepScanning, setKeepScanning] = useState(true);
  const [recent, setRecent] = useState<RecentScan[]>([]);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);

  // The camera callback outlives any single render, so it must read the latest
  // props/state through refs rather than the values captured when the effect ran.
  const onScanRef = useRef(onScan);
  const onOpenChangeRef = useRef(onOpenChange);
  const keepScanningRef = useRef(false);
  useEffect(() => {
    onScanRef.current = onScan;
    onOpenChangeRef.current = onOpenChange;
    keepScanningRef.current = continuous && keepScanning;
  });

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setRecent([]);
      setTorchOn(false);
      setDeviceId("");
      lastScanRef.current = null;
      try {
        setKeepScanning(localStorage.getItem(KEEP_SCANNING_KEY) !== "0");
      } catch {
        // Storage blocked: stay on the default (keep scanning).
      }
    });
  }, [open]);

  async function processDecoded(text: string, controls?: { stop: () => void }) {
    const now = Date.now();
    const last = lastScanRef.current;
    if (last && last.code === text && now - last.at < SAME_CODE_COOLDOWN_MS) {
      last.at = now;
      return;
    }
    lastScanRef.current = { code: text, at: now };

    if (!keepScanningRef.current) {
      // Stop the continuous-scan loop immediately, synchronously, rather than
      // waiting for React to notice `open` flipped false and run this effect's
      // cleanup — that round-trip leaves the loop armed long enough to decode
      // the same still-visible barcode again and double-fire onScan.
      controls?.stop();
      // Callers in continuous mode report their own success/failure beep.
      if (!continuous) scanFeedback("success");
      Promise.resolve(onScanRef.current(text)).catch((err) =>
        console.error("Barcode scan handler failed:", err),
      );
      onOpenChangeRef.current(false);
      return;
    }

    let outcome: ScanOutcome;
    try {
      outcome = (await onScanRef.current(text)) ?? { ok: true, label: text };
    } catch (err) {
      console.error("Barcode scan handler failed:", err);
      scanFeedback("error");
      outcome = { ok: false, label: t("scanFailed") };
    }
    setRecent((prev) => {
      const [first, ...rest] = prev;
      if (first && outcome.ok && first.ok && first.label === outcome.label) {
        return [{ ...first, count: first.count + 1 }, ...rest];
      }
      return [{ ...outcome, id: now, count: 1 }, ...prev].slice(0, 6);
    });
  }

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
        const reader = await createReader();
        if (cancelled || !videoRef.current) return;

        const controls = await reader.decodeFromConstraints(
          {
            video: {
              width: { ideal: 1280 },
              height: { ideal: 720 },
              ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "environment" }),
            },
          },
          videoRef.current,
          (result, _error, scanControls) => {
            if (result) void processDecoded(result.getText(), scanControls);
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;

        const stream = videoRef.current?.srcObject;
        const track = stream instanceof MediaStream ? stream.getVideoTracks()[0] : undefined;
        trackRef.current = track ?? null;
        const caps = (track?.getCapabilities?.() ?? {}) as TorchCapabilities;
        setTorchSupported(!!caps.torch);
        if (caps.focusMode?.includes("continuous")) {
          track
            ?.applyConstraints({ advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet] })
            .catch(() => {});
        }

        // Labels are only populated after camera permission is granted, hence here.
        const all = await navigator.mediaDevices.enumerateDevices();
        if (!cancelled) setDevices(all.filter((d) => d.kind === "videoinput"));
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
      trackRef.current = null;
      setTorchSupported(false);
      setTorchOn(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deviceId]);

  async function toggleTorch() {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as unknown as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      toast.error(t("torchFailed"));
    }
  }

  // Tapping the preview asks the camera to re-focus. Support is patchy (Chrome on
  // Android honours it on many phones, iOS Safari doesn't) so every failure is silent.
  async function refocus() {
    const track = trackRef.current;
    if (!track) return;
    const caps = (track.getCapabilities?.() ?? {}) as TorchCapabilities;
    const modes = caps.focusMode ?? [];
    try {
      if (modes.includes("single-shot")) {
        await track.applyConstraints({ advanced: [{ focusMode: "single-shot" } as unknown as MediaTrackConstraintSet] });
        if (modes.includes("continuous")) {
          setTimeout(() => {
            track
              .applyConstraints({ advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet] })
              .catch(() => {});
          }, 1200);
        }
      }
    } catch {
      // Not supported on this camera.
    }
  }

  async function scanPhoto(file: File) {
    setPhotoBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const reader = await createReader();
      const result = await reader.decodeFromImageUrl(url);
      await processDecoded(result.getText());
    } catch {
      scanFeedback("error");
      toast.error(t("noBarcodeInPhoto"));
    } finally {
      URL.revokeObjectURL(url);
      setPhotoBusy(false);
    }
  }

  function changeKeepScanning(next: boolean) {
    setKeepScanning(next);
    try {
      localStorage.setItem(KEEP_SCANNING_KEY, next ? "1" : "0");
    } catch {
      // Preference just won't persist.
    }
  }

  const photoButton = (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void scanPhoto(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={photoBusy}
        onClick={() => fileRef.current?.click()}
        className="gap-1.5 text-xs"
      >
        <ImageUp className="h-3.5 w-3.5" />
        {t("scanFromPhoto")}
      </Button>
    </>
  );

  const scannedCount = recent.reduce((sum, r) => sum + (r.ok ? r.count : 0), 0);
  const showList = continuous && keepScanning;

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
          <div className="flex flex-col items-center gap-3 px-6 pb-6 pt-2 text-center">
            <CameraOff className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{error}</p>
            {photoButton}
          </div>
        ) : (
          <>
            <div
              className="relative aspect-square w-full overflow-hidden bg-black"
              onClick={() => void refocus()}
            >
              <video
                ref={videoRef}
                className="h-full w-full object-cover"
                muted
                playsInline
                autoPlay
              />
              <div className="pointer-events-none absolute inset-8 rounded-xl border-2 border-primary/80" />
              {torchSupported ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleTorch();
                  }}
                  aria-label={torchOn ? t("torchOff") : t("torchOn")}
                  title={torchOn ? t("torchOff") : t("torchOn")}
                  className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
                >
                  {torchOn ? <Zap className="h-4 w-4 fill-yellow-300 text-yellow-300" /> : <ZapOff className="h-4 w-4" />}
                </button>
              ) : null}
            </div>
            <p className="px-4 pt-3 text-center text-xs text-muted-foreground">{hint}</p>

            {continuous ? (
              <div className="flex items-center gap-2 px-4 pt-3">
                <Switch
                  id="scanner-keep-scanning"
                  size="sm"
                  checked={keepScanning}
                  onCheckedChange={changeKeepScanning}
                />
                <Label htmlFor="scanner-keep-scanning" className="cursor-pointer text-xs font-medium">
                  {t("keepScanning")}
                </Label>
              </div>
            ) : null}

            {showList && recent.length > 0 ? (
              <ul className="mx-4 mt-3 flex max-h-32 flex-col gap-1 overflow-y-auto">
                {recent.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs"
                  >
                    {entry.ok ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <X className="h-3.5 w-3.5 shrink-0 text-destructive" />
                    )}
                    <span className="min-w-0 flex-1 truncate font-medium">{entry.label}</span>
                    {entry.count > 1 ? (
                      <span className="shrink-0 font-semibold text-muted-foreground">×{entry.count}</span>
                    ) : null}
                    {entry.unknownCode && onUnknown ? (
                      <button
                        type="button"
                        onClick={() => onUnknown(entry.unknownCode!)}
                        className="flex shrink-0 items-center gap-1 font-semibold text-primary"
                      >
                        <Link2 className="h-3 w-3" />
                        {unknownActionLabel ?? t("linkAction")}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 p-4">
              {devices.length > 1 ? (
                <select
                  value={deviceId}
                  onChange={(e) => setDeviceId(e.target.value)}
                  aria-label={t("camera")}
                  className="h-8 min-w-0 max-w-[9rem] rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="">{t("defaultCamera")}</option>
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `${t("camera")} ${i + 1}`}
                    </option>
                  ))}
                </select>
              ) : null}
              {photoButton}
              {showList ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                  className="ml-auto text-xs"
                >
                  {t("done", { count: scannedCount })}
                </Button>
              ) : null}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
