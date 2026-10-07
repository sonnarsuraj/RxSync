"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ImagePlus, PenLine, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ImageCropDialog, type CropPurpose } from "@/components/image-crop-dialog";
import { saveInvoiceBranding } from "@/lib/actions/invoice-branding";

export type BrandingSettings = {
  logo: string | null;
  signature: string | null; // uploaded image, or an old pasted link
  watermark: "name" | "logo" | "none";
};

// Checkerboard so a transparent signature is visibly transparent.
const CHECKER = "bg-[length:12px_12px] bg-[linear-gradient(45deg,#0000000d_25%,transparent_25%),linear-gradient(-45deg,#0000000d_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#0000000d_75%),linear-gradient(-45deg,transparent_75%,#0000000d_75%)] bg-[position:0_0,0_6px,6px_-6px,-6px_0]";

export function InvoiceBrandingCard({ initial }: { initial: BrandingSettings }) {
  const t = useTranslations("Branding");
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<CropPurpose>("logo");
  const [photo, setPhoto] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function pick(purpose: CropPurpose) {
    setTarget(purpose);
    fileRef.current?.click();
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(t("notImage"));
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => setPhoto(url);
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error(t("cannotOpen"));
    };
    probe.src = url;
  }

  function closeCrop() {
    if (photo) URL.revokeObjectURL(photo);
    setPhoto(null);
  }

  function save(input: Parameters<typeof saveInvoiceBranding>[0], ok: string) {
    start(async () => {
      const r = await saveInvoiceBranding(input);
      if (r.error) toast.error(t(r.error === "tooLarge" ? "tooLarge" : r.error === "notOwner" ? "notOwner" : "saveFailed"));
      else {
        toast.success(ok);
        router.refresh();
      }
    });
  }

  const slot = (purpose: CropPurpose, value: string | null) => (
    <div className="flex flex-col gap-2">
      <Label>{t(purpose === "logo" ? "logo" : "signature")}</Label>
      <div className="flex items-center gap-3 rounded-xl border border-border p-3">
        <div className={cn("flex h-20 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white", purpose === "signature" && CHECKER)}>
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="max-h-full max-w-full object-contain" />
          ) : purpose === "logo" ? (
            <ImagePlus className="h-6 w-6 text-muted-foreground" />
          ) : (
            <PenLine className="h-6 w-6 text-muted-foreground" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-xs text-muted-foreground">{t(purpose === "logo" ? "logoHint" : "signatureHint")}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => pick(purpose)}>
              {value ? t("change") : t("upload")}
            </Button>
            {value ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => save(purpose === "logo" ? { logo: null } : { signature: null }, t("removed"))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
          onClick={(e) => ((e.target as HTMLInputElement).value = "")}
        />
        <div className="grid gap-4 md:grid-cols-2">
          {slot("logo", initial.logo)}
          {slot("signature", initial.signature)}
        </div>

        <div className="flex flex-col gap-2">
          <Label>{t("watermark")}</Label>
          <div className="flex w-fit flex-wrap gap-1 rounded-xl border border-border/60 bg-muted/60 p-1">
            {(["name", "logo", "none"] as const).map((w) => (
              <button
                key={w}
                type="button"
                disabled={pending || (w === "logo" && !initial.logo)}
                title={w === "logo" && !initial.logo ? t("watermarkNeedsLogo") : undefined}
                onClick={() => w !== initial.watermark && save({ watermark: w }, t("saved"))}
                className={cn(
                  "rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  initial.watermark === w ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(w === "name" ? "watermarkName" : w === "logo" ? "watermarkLogo" : "watermarkNone")}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{t("watermarkHint")}</p>
        </div>

        {photo ? (
          <ImageCropDialog
            src={photo}
            purpose={target}
            onCancel={closeCrop}
            onDone={(dataUrl) => {
              closeCrop();
              save(target === "logo" ? { logo: dataUrl } : { signature: dataUrl }, t("saved"));
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
