"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { SupportWhatsAppLink } from "@/components/support-whatsapp";
import Cropper, { type Area } from "react-easy-crop";
import { Camera, Keyboard, QrCode, ScanLine, ShieldCheck, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { isValidVpa, parseUpiQr, upiFromVpa, type ParsedUpi } from "@/lib/upi";
import { removePaymentQr, savePaymentQr, setPaymentQrMode } from "@/lib/actions/payment-qr";

export type SavedPaymentQr = {
  vpa: string | null;
  payeeName: string | null;
  payload: string | null;
  signed: boolean;
  image: string | null;
  mode: "due" | "always";
};

type Draft = { kind: "upi"; upi: ParsedUpi } | { kind: "image"; image: string };
type Stage = "idle" | "scanning" | "crop" | "manual" | "preview";

const OUTPUT_PX = 480;

// QR reading runs in the browser (the photo never leaves the device unless the
// owner saves a cropped image). Uses @zxing/library's core decoder directly
// (lazy-loaded) with several passes, because owners upload anything from a
// clean screenshot to a tilted, dim phone photo of a branded standee:
// full size and a downscaled copy, each with two binarizers, TRY_HARDER on.
async function readQr(source: string | HTMLCanvasElement): Promise<string | null> {
  const [Z, { HTMLCanvasElementLuminanceSource }] = await Promise.all([import("@zxing/library"), import("@zxing/browser")]);
  const canvas = typeof source === "string" ? await imageToCanvas(source) : source;
  const hints = new Map<import("@zxing/library").DecodeHintType, unknown>([
    [Z.DecodeHintType.TRY_HARDER, true],
    [Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.QR_CODE]],
  ]);
  const passes: HTMLCanvasElement[] = [canvas];
  const longest = Math.max(canvas.width, canvas.height);
  if (longest > 1600) passes.push(scaleCanvas(canvas, 1600 / longest));
  for (const c of passes) {
    const luminance = new HTMLCanvasElementLuminanceSource(c);
    for (const binarizer of [new Z.HybridBinarizer(luminance), new Z.GlobalHistogramBinarizer(luminance)]) {
      try {
        return new Z.QRCodeReader().decode(new Z.BinaryBitmap(binarizer), hints).getText();
      } catch {
        // try the next pass
      }
    }
  }
  return null;
}

async function imageToCanvas(src: string) {
  const img = await loadImage(src);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  (c.getContext("2d") as CanvasRenderingContext2D).drawImage(img, 0, 0);
  return c;
}

function scaleCanvas(src: HTMLCanvasElement, factor: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * factor);
  c.height = Math.round(src.height * factor);
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

async function qrDataUrl(text: string) {
  const QR = await import("qrcode");
  return QR.toDataURL(text, { errorCorrectionLevel: "M", margin: 1, width: 220 });
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function cropToCanvas(src: string, area: Area) {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_PX;
  canvas.height = OUTPUT_PX;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, OUTPUT_PX, OUTPUT_PX);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, OUTPUT_PX, OUTPUT_PX);
  return canvas;
}

export function PaymentQrCard({ storeName, saved }: { storeName: string; saved: SavedPaymentQr }) {
  const t = useTranslations("PaymentQr");
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [photo, setPhoto] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [savedPreview, setSavedPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [vpa, setVpa] = useState("");
  const [payee, setPayee] = useState(storeName);
  const [mode, setMode] = useState<"due" | "always">(saved.mode);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, start] = useTransition();

  const hasSaved = Boolean(saved.payload || saved.image);

  // A saved UPI code is drawn fresh (async); a saved cropped image is shown as is.
  useEffect(() => {
    let alive = true;
    if (saved.payload) void qrDataUrl(saved.payload).then((u) => alive && setSavedPreview(u));
    return () => {
      alive = false;
    };
  }, [saved.payload]);
  const shownSaved = saved.payload ? savedPreview : saved.image;

  // Release the object URL of the uploaded photo when it is replaced.
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo) : undefined), [photo]);

  const showDraft = useCallback(async (d: Draft) => {
    setDraft(d);
    setPreview(d.kind === "upi" ? await qrDataUrl(d.upi.payload) : d.image);
    setConfirmed(false);
    setStage("preview");
  }, []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(t("notImage"));
      return;
    }
    const url = URL.createObjectURL(file);
    // The browser must be able to open the photo at all (e.g. iPhone HEIC
    // often can't be opened on a computer): say so instead of hanging.
    try {
      await loadImage(url);
    } catch {
      URL.revokeObjectURL(url);
      toast.error(t("cannotOpen"));
      return;
    }
    setPhoto(url);
    setNotice(null);
    setStage("scanning");
    const text = await readQr(url).catch(() => null);
    const upi = text ? parseUpiQr(text) : null;
    if (upi) {
      await showDraft({ kind: "upi", upi });
      return;
    }
    // Couldn't read it (or it isn't a UPI QR): let the owner frame it by hand.
    setNotice(text ? t("notUpiQr") : t("couldNotRead"));
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setStage("crop");
  }

  async function applyCrop() {
    if (!photo || !area) return;
    const canvas = await cropToCanvas(photo, area);
    const text = await readQr(canvas).catch(() => null);
    const upi = text ? parseUpiQr(text) : null;
    if (upi) {
      toast.success(t("readAfterCrop"));
      await showDraft({ kind: "upi", upi });
      return;
    }
    let image = canvas.toDataURL("image/png");
    if (image.length > 280_000) image = canvas.toDataURL("image/jpeg", 0.85);
    await showDraft({ kind: "image", image });
  }

  async function applyTyped() {
    if (!isValidVpa(vpa)) {
      toast.error(t("badVpa"));
      return;
    }
    await showDraft({ kind: "upi", upi: upiFromVpa(vpa, payee || storeName) });
  }

  function save() {
    if (!draft) return;
    start(async () => {
      const r = await savePaymentQr(
        draft.kind === "upi"
          ? { mode, payload: draft.upi.payload, payeeName: draft.upi.payeeName ?? storeName }
          : { mode, image: draft.image },
      );
      if (r.error) {
        toast.error(t(r.error === "notOwner" ? "notOwner" : r.error === "badVpa" || r.error === "notUpi" ? "badVpa" : "saveFailed"));
        return;
      }
      toast.success(t("saved"));
      setStage("idle");
      setDraft(null);
      setPhoto(null);
      router.refresh();
    });
  }

  function changeMode(next: "due" | "always") {
    setMode(next);
    if (!hasSaved || stage !== "idle") return;
    start(async () => {
      const r = await setPaymentQrMode(next);
      if (r.error) toast.error(t("saveFailed"));
      else router.refresh();
    });
  }

  function remove() {
    if (!window.confirm(t("removeConfirm"))) return;
    start(async () => {
      const r = await removePaymentQr();
      if (r.error) toast.error(t("saveFailed"));
      else {
        toast.success(t("removed"));
        router.refresh();
      }
    });
  }

  const modeChooser = (
    <div className="flex flex-col gap-2">
      <Label>{t("showOn")}</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["always", "due"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => changeMode(m)}
            disabled={pending}
            className={cn(
              "rounded-xl border p-3 text-left text-xs transition-colors",
              mode === m ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50",
            )}
          >
            <span className="block text-sm font-semibold">{t(m === "due" ? "modeDue" : "modeAlways")}</span>
            <span className="mt-0.5 block text-muted-foreground">{t(m === "due" ? "modeDueHint" : "modeAlwaysHint")}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <QrCode className="h-5 w-5 text-primary" />
          {t("title")}
        </CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} onClick={(e) => ((e.target as HTMLInputElement).value = "")} />

        {stage === "idle" ? (
          <>
            {hasSaved ? (
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:flex-row sm:flex-wrap sm:items-center">
                {shownSaved ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={shownSaved} alt="" className="h-28 w-28 shrink-0 rounded-lg border border-border bg-white object-contain p-1" />
                ) : (
                  <div className="h-28 w-28 shrink-0 animate-pulse rounded-lg bg-muted" />
                )}
                <div className="min-w-0 text-sm sm:flex-[1_1_15rem]">
                  <p className="font-semibold">{saved.vpa ? t("savedUpi") : t("savedImage")}</p>
                  {saved.vpa ? <p className="break-all text-muted-foreground">{saved.vpa}</p> : null}
                  {saved.payeeName ? <p className="text-muted-foreground">{saved.payeeName}</p> : null}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {saved.vpa ? (saved.signed ? t("signedNote") : t("amountNote")) : t("imageNote")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={pending}>
                    {t("change")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setStage("manual")} disabled={pending}>
                    {t("typeUpi")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={remove} disabled={pending} className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <>
              <div className="rounded-xl border border-border bg-muted/40 p-4">
                <p className="text-sm font-semibold">{t("stepsTitle")}</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                  <li>{t("step1")}</li>
                  <li>{t("step2")}</li>
                  <li>{t("step3")}</li>
                </ol>
                <p className="mt-2 text-xs text-muted-foreground">{t("stepsOr")}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-6 text-center transition-colors hover:bg-primary/10"
                >
                  <Camera className="h-7 w-7 text-primary" />
                  <span className="text-sm font-semibold">{t("upload")}</span>
                  <span className="text-xs text-muted-foreground">{t("uploadHint")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStage("manual")}
                  className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-6 text-center transition-colors hover:bg-muted/50"
                >
                  <Keyboard className="h-7 w-7 text-muted-foreground" />
                  <span className="text-sm font-semibold">{t("typeUpi")}</span>
                  <span className="text-xs text-muted-foreground">{t("typeUpiHint")}</span>
                </button>
              </div>
              <SupportWhatsAppLink variant="text" labelKey="supportSetup" note="I need help adding my payment QR." />
              </>
            )}
            {hasSaved ? modeChooser : null}
          </>
        ) : null}

        {stage === "scanning" ? (
          <div className="flex items-center gap-3 rounded-xl border border-border p-6 text-sm">
            <ScanLine className="h-5 w-5 animate-pulse text-primary" />
            {t("scanning")}
          </div>
        ) : null}

        {stage === "crop" && photo ? (
          <div className="flex flex-col gap-3">
            {notice ? <p className="rounded-lg bg-amber-100 dark:bg-amber-400/15 px-3 py-2 text-xs text-warning">{notice}</p> : null}
            <div className="relative h-80 w-full overflow-hidden rounded-xl bg-neutral-900">
              <Cropper
                image={photo}
                crop={crop}
                zoom={zoom}
                minZoom={1}
                maxZoom={6}
                aspect={1}
                showGrid
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={(_, px) => setArea(px)}
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">{t("zoom")}</span>
              <input type="range" min={1} max={6} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-[var(--primary)]" />
            </div>
            <p className="text-xs text-muted-foreground">{t("cropHint")}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setStage("idle")}>
                {t("cancel")}
              </Button>
              <Button variant="outline" onClick={() => fileRef.current?.click()}>
                {t("otherPhoto")}
              </Button>
              <Button onClick={() => void applyCrop()} disabled={!area}>
                {t("useCrop")}
              </Button>
            </div>
          </div>
        ) : null}

        {stage === "manual" ? (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="upi-vpa">{t("upiId")}</Label>
                <Input id="upi-vpa" value={vpa} onChange={(e) => setVpa(e.target.value.trim())} placeholder="storename@okhdfcbank" autoComplete="off" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="upi-name">{t("payeeName")}</Label>
                <Input id="upi-name" value={payee} onChange={(e) => setPayee(e.target.value)} maxLength={100} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t("upiIdHint")}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setStage("idle")}>
                {t("cancel")}
              </Button>
              <Button onClick={() => void applyTyped()} disabled={!vpa}>
                {t("continue")}
              </Button>
            </div>
          </div>
        ) : null}

        {stage === "preview" && draft ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="h-36 w-36 shrink-0 rounded-lg border border-border bg-white object-contain p-1" />
              ) : null}
              <div className="min-w-0 text-sm">
                {draft.kind === "upi" ? (
                  <>
                    <p className="font-semibold">{t("foundTitle")}</p>
                    <p className="mt-1 break-all text-base font-bold">{draft.upi.vpa}</p>
                    {draft.upi.payeeName ? <p className="text-muted-foreground">{draft.upi.payeeName}</p> : null}
                    <p className="mt-2 text-xs text-muted-foreground">{draft.upi.signed ? t("signedNote") : t("amountNote")}</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold">{t("imageTitle")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{t("imageNote")}</p>
                  </>
                )}
              </div>
            </div>

            {modeChooser}

            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--primary)]" />
              <span>{draft.kind === "upi" ? t("confirmUpi", { vpa: draft.upi.vpa }) : t("confirmImage")}</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("securityNote")}
              </span>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setStage("idle")} disabled={pending}>
                  {t("cancel")}
                </Button>
                <Button onClick={save} disabled={!confirmed || pending} loading={pending}>
                  {t("save")}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
