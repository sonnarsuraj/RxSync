"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Cropper, { type Area } from "react-easy-crop";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Crop an uploaded photo (WhatsApp-DP style: drag + zoom inside a fixed frame)
// and hand back a small data URL. Used for the invoice logo and signature.
//
// "signature" mode also turns the paper white/grey transparent and trims the
// empty margin, so a phone photo of a signature on paper prints like ink.

export type CropPurpose = "logo" | "signature";

const MAX_DATA_URL = 280_000;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function inkOnly(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  // Paper is the bright majority; anything clearly darker is ink. Soft edge
  // between 150 and 205 luminance keeps strokes smooth.
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const alpha = lum >= 205 ? 0 : lum <= 150 ? 255 : Math.round(((205 - lum) / 55) * 255);
    d[i + 3] = Math.min(d[i + 3], alpha);
    if (alpha > 0) {
      // Deepen the stroke a little so faint pen shows on paper.
      d[i] = Math.round(d[i] * 0.6);
      d[i + 1] = Math.round(d[i + 1] * 0.6);
      d[i + 2] = Math.round(d[i + 2] * 0.7);
    }
  }
  ctx.putImageData(img, 0, 0);
  // Trim to the ink, keeping a small margin.
  let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (d[(y * canvas.width + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return canvas; // nothing detected: keep as is
  const pad = 8;
  const w = Math.min(canvas.width, maxX - minX + 1 + pad * 2);
  const h = Math.min(canvas.height, maxY - minY + 1 + pad * 2);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")?.drawImage(canvas, Math.max(0, minX - pad), Math.max(0, minY - pad), w, h, 0, 0, w, h);
  return out;
}

async function render(src: string, area: Area, purpose: CropPurpose) {
  const img = await loadImage(src);
  // Output at most 600px on the long side: crisp in print, small in the DB.
  const scale = Math.min(1, 600 / Math.max(area.width, area.height));
  let canvas = document.createElement("canvas");
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  if (purpose === "signature") canvas = inkOnly(canvas);
  let url = canvas.toDataURL("image/png");
  if (url.length > MAX_DATA_URL) url = canvas.toDataURL("image/webp", 0.9);
  return url;
}

export function ImageCropDialog({
  src,
  purpose,
  onCancel,
  onDone,
}: {
  src: string;
  purpose: CropPurpose;
  onCancel: () => void;
  onDone: (dataUrl: string) => void;
}) {
  const t = useTranslations("Branding");
  const shapes = purpose === "signature" ? [{ key: "wide", aspect: 3 }] : [{ key: "square", aspect: 1 }, { key: "wide", aspect: 3 }];
  const [shape, setShape] = useState(shapes[0]);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="w-[95vw] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(purpose === "logo" ? "cropLogoTitle" : "cropSignatureTitle")}</DialogTitle>
        </DialogHeader>
        {shapes.length > 1 ? (
          <div className="flex w-fit gap-1 rounded-xl border border-border/60 bg-muted/60 p-1">
            {shapes.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setShape(s)}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-semibold",
                  shape.key === s.key ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {t(s.key === "square" ? "shapeSquare" : "shapeWide")}
              </button>
            ))}
          </div>
        ) : null}
        <div className="relative h-72 w-full overflow-hidden rounded-xl bg-neutral-900">
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            minZoom={1}
            maxZoom={6}
            aspect={shape.aspect}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, px) => setArea(px)}
          />
        </div>
        <input type="range" min={1} max={6} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-[var(--primary)]" />
        <p className="text-xs text-muted-foreground">{t(purpose === "logo" ? "cropLogoHint" : "cropSignatureHint")}</p>
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            disabled={!area || busy}
            loading={busy}
            onClick={async () => {
              if (!area) return;
              setBusy(true);
              try {
                onDone(await render(src, area, purpose));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("useThis")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
